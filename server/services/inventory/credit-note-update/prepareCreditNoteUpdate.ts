// Extracted from ./creditNoteUpdate.ts
import type Decimal from "decimal.js";
import type { CreditNoteBody } from "../credit-note-create/creditNoteCreate";
import { and, eq } from "drizzle-orm";
import { creditNoteItems, vouchers } from "@shared/schema";
import type { DbTransaction } from "../../../db";
import {
  addInventoryValues,
  inventoryMoney,
  multiplyInventoryValues,
  toInventoryDecimal,
} from "../../../lib/inventoryMath";
import { assertZmwImportPrices, type LockedPosCurrency } from "../../pos/posZmwRatePolicy";
import { type NoteType, reverseNoteLineInventoryTx } from "../creditNoteInventory";
import { inventoryLedgerNetTx } from "../value-exact-reversal/valueExactReversal";
import { assertVoucherEditableTx } from "../../accounting/voucherCorrection";
import type { EditVersionCheck } from "../../accounting/voucher/assertEditVersion";
import { noteCashEntry } from "../shared/creditNoteEntries";

export class CreditNoteRefusal extends Error {
  constructor(
    readonly status: number,
    readonly body: { message: string; code?: string }
  ) {
    super(body.message);
    this.name = "CreditNoteRefusal";
  }
}

export async function prepareCreditNoteUpdate(
  input: unknown,
  tx: DbTransaction,
  voucherId: number,
  companyId: number,
  versionCheck?: EditVersionCheck
) {
  const { voucherDate, cashAccountId, cashAccountType, description, items, currency, exchangeRate } = (input ??
    {}) as CreditNoteBody;
  const [voucher] = await tx
    .select()
    .from(vouchers)
    .where(and(eq(vouchers.id, voucherId), eq(vouchers.companyId, companyId)));
  if (!voucher) throw new CreditNoteRefusal(404, { message: "Credit note not found" });
  // Without lines the edit used to fail midway (500); it is refused up front.
  if (!Array.isArray(items) || items.length === 0) {
    throw new CreditNoteRefusal(400, { message: "At least one item is required" });
  }

  // A historic Kwacha refund keeps the rate originally recorded on this
  // note. Editing its date/currency would require a reversal and rebook.
  const wasZmwNote = () => {
    const wasZmw = voucher.currency === "ZMW";
    if (wasZmw && voucherDate && voucherDate !== String(voucher.voucherDate)) {
      throw new CreditNoteRefusal(409, {
        code: "ZMW_REFUND_DATE_LOCKED",
        message: "Reverse and rebook to change the date of a Kwacha refund.",
      });
    }
    if (
      wasZmw &&
      ((currency !== undefined && currency !== "ZMW") ||
        (exchangeRate != null && !toInventoryDecimal(exchangeRate).eq(voucher.exchangeRate || "0")))
    ) {
      throw new CreditNoteRefusal(409, {
        code: "ZMW_REFUND_RATE_LOCKED",
        message: "Cannot change the original Kwacha refund currency or locked rate.",
      });
    }
    return wasZmw;
  };
  const wasZmw = wasZmwNote();
  validatePreviousCurrency(wasZmw, currency);
  if (wasZmw && !voucher.exchangeRate) {
    throw new CreditNoteRefusal(409, {
      code: "ZMW_REFUND_RATE_MISSING",
      message: "Original ZMW refund has no locked exchange rate.",
    });
  }
  const lockedPosCurrency: LockedPosCurrency = {
    currency: voucher.currency || "USD",
    exchangeRate: voucher.exchangeRate == null ? null : String(voucher.exchangeRate),
  };
  if (wasZmw) {
    assertZmwImportPrices(
      items.map((item: { refundRate: unknown; originalCurrencyRate?: unknown }) => ({
        rate: item.refundRate,
        originalCurrencyRate: item.originalCurrencyRate,
      })),
      lockedPosCurrency
    );
  }

  const getNoteType = () => {
    const noteType = voucher.voucherType;
    if (!["Credit Note", "Debit Note"].includes(noteType || "")) {
      throw new CreditNoteRefusal(400, { message: "Not a credit/debit note" });
    }

    for (const item of items) {
      if (!item.stockItemId || isNaN(Number(item.stockItemId))) {
        throw new CreditNoteRefusal(400, { message: `Invalid stockItemId: ${item.stockItemId}` });
      }
      if (!item.locationId || isNaN(Number(item.locationId))) {
        throw new CreditNoteRefusal(400, {
          message: `Invalid locationId for item ${item.stockItemId}: ${item.locationId}`,
        });
      }
      const qty = toInventoryDecimal(item.quantity);
      if (!qty.isFinite() || !qty.isPositive()) {
        throw new CreditNoteRefusal(400, {
          message: `Invalid quantity for item ${item.stockItemId}: ${item.quantity}`,
        });
      }
    }
    return noteType;
  };
  const noteType = getNoteType();
  const oldItems = await tx.select().from(creditNoteItems).where(eq(creditNoteItems.voucherId, voucherId));

  // Phase 22 (B), PE9/G4: open-period edit, audited below; closed period → 409.
  const editContext = await assertVoucherEditableTx(tx, voucherId, {
    companyId,
    newVoucherDate: voucherDate ?? null,
    versionCheck,
  });
  const existingItems = await tx.select().from(creditNoteItems).where(eq(creditNoteItems.voucherId, voucherId));
  // Wave 11: the old lines move back exactly their value_moved.
  const ledgerBefore = await inventoryLedgerNetTx(tx, companyId, [voucherId]);
  const subLedgerDeltas: Decimal[] = [];
  for (const item of existingItems) {
    subLedgerDeltas.push(
      await reverseNoteLineInventoryTx(tx, {
        companyId,
        noteType: noteType as NoteType,
        voucherId,
        line: item,
      })
    );
  }

  await tx.delete(creditNoteItems).where(eq(creditNoteItems.voucherId, voucherId));

  const { totalRefundAmount, totalInventoryValue } = noteTotals(items);
  await tx
    .update(vouchers)
    .set({
      voucherDate,
      description: description || voucher.description,
      totalAmount: inventoryMoney(totalRefundAmount),
    })
    .where(eq(vouchers.id, voucherId));

  // The note's lines are rewritten together by the caller (replaceVoucherEntriesTx).
  const cashEntry = getCashEntry(noteType, cashAccountId, cashAccountType, totalRefundAmount, lockedPosCurrency);
  return {
    cashEntry,
    voucherDate,
    cashAccountId,
    items,
    voucher,
    noteType,
    oldItems,
    editContext,
    ledgerBefore,
    subLedgerDeltas,
    totalRefundAmount,
    totalInventoryValue,
  };
}

function noteTotals(items: NonNullable<CreditNoteBody["items"]>) {
  let totalRefundAmount = toInventoryDecimal(0);
  let totalInventoryValue = toInventoryDecimal(0);
  for (const item of items) {
    const qty = toInventoryDecimal(item.quantity);
    const refundRate = toInventoryDecimal(item.refundRate);
    const inventoryCost = toInventoryDecimal(item.inventoryCost);
    totalRefundAmount = addInventoryValues(totalRefundAmount, multiplyInventoryValues(qty, refundRate));
    totalInventoryValue = addInventoryValues(totalInventoryValue, multiplyInventoryValues(qty, inventoryCost));
  }
  return { totalRefundAmount, totalInventoryValue };
}

function validatePreviousCurrency(wasZmw: boolean, currency: string | null | undefined) {
  if (!wasZmw && currency === "ZMW") {
    throw new CreditNoteRefusal(409, {
      code: "REFUND_CURRENCY_LOCKED",
      message: "Cannot change an existing refund's currency to ZMW.",
    });
  }
}

function getCashEntry(
  noteType: string,
  cashAccountId: number | undefined,
  cashAccountType: string | undefined,
  totalRefundAmount: Decimal,
  lockedPosCurrency: LockedPosCurrency
) {
  return noteCashEntry({
    noteType,
    cashAccountId,
    cashAccountType,
    totalRefundAmount,
    currency: lockedPosCurrency,
  });
}
