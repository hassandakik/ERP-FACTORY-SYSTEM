import type { CreditNoteLineBody } from "./creditNoteCreateTypes";
/**
 * A Credit or Debit Note on the caller's transaction: the one way the live route
 * (POST /api/credit-notes) and the replay of a note made offline on a PC
 * (server/edge/creditNoteApply.ts) create one. Refusals keep the live
 * route's 400 messages (as HttpError). The note's voucher, its cash and
 * inventory lines, the stock movements, the revaluation and variance lines and
 * the audit row are written together; the voucher number is gapless.
 */
import { and, eq } from "drizzle-orm";
import { creditNoteItems, locations, stockItems, vouchers, type Voucher } from "@shared/schema";
import type { DbTransaction } from "../../../db";
import { HttpError } from "../../../lib/httpHandlers";
import {
  addInventoryValues,
  inventoryMoney,
  inventoryQuantity,
  inventoryUnitCost,
  multiplyInventoryValues,
  subtractInventoryValues,
  toInventoryDecimal,
} from "../../../lib/inventoryMath";
import { assertZmwImportPrices, resolveLockedZmwPosCurrency } from "../../pos/posZmwRatePolicy";
import { getOrCreateInventoryControlAccount } from "../../accounting/inventoryControlAccount";
import { logAudit } from "../../../routes/helpers/_helpers";
import { applyNoteLineInventoryTx } from "../creditNoteInventory";
import { noteCashEntry, noteClosingEntriesTx, noteInventoryEntry, type NoteEntry } from "../shared/creditNoteEntries";
import { postStockMovementTx } from "../stockMovementIntegrityService";
import { allocateVoucherNumberTx } from "../../accounting/voucher/voucherNumbering";
import { replaceVoucherEntriesTx } from "../../accounting/replaceVoucherEntriesTx";
import { canonicalStockMovementAdapter } from "../../../routes/credit-note/getOrCreateSalesReturnsAccount";
import type { CreditNoteBody } from "./creditNoteCreateTypes";
export type { CreditNoteLineBody, CreditNoteBody } from "./creditNoteCreateTypes";

export async function createCreditNoteTx(
  tx: DbTransaction,
  companyId: number,
  input: unknown,
  actor: { userId: string; username: string }
): Promise<Voucher> {
  const { noteType, voucherDate, cashAccountId, cashAccountType, description, items, currency, exchangeRate } =
    (input ?? {}) as CreditNoteBody;
  if (!noteType || !["Credit Note", "Debit Note"].includes(noteType)) {
    throw new HttpError(400, "Invalid note type. Must be 'Credit Note' or 'Debit Note'");
  }
  if (!voucherDate) throw new HttpError(400, "Voucher date is required");
  if (!cashAccountId || !cashAccountType) throw new HttpError(400, "Cash/Bank account is required");
  if (!items || !Array.isArray(items) || items.length === 0) {
    throw new HttpError(400, "At least one item is required");
  }

  for (const item of items) {
    validateCreditItem(item);
  }

  const lockedPosCurrency = await resolveLockedZmwPosCurrency(companyId, voucherDate, currency, exchangeRate);
  assertZmwImportPrices(
    items.map((item: { refundRate: unknown; originalCurrencyRate?: unknown }) => ({
      rate: item.refundRate,
      originalCurrencyRate: item.originalCurrencyRate,
    })),
    lockedPosCurrency
  );

  const { totalRefundAmount, totalInventoryValue } = calculateRefundTotals(items);

  // Phase 22 (B), PE8: the gapless number (CN-/DN-<company>-YYYY-000001).
  // The header is created first: the inventory lines are the value the
  // sub-ledger moved, known only after the stock movements, which are keyed
  // by this voucher's id (listed in the phase 22 B wave log). The lines are
  // then written together by replaceVoucherEntriesTx.
  const voucherNumber = await allocateVoucherNumberTx(tx, { companyId, voucherType: noteType, voucherDate });
  const [createdVoucher] = await tx
    .insert(vouchers)
    .values({
      companyId,
      voucherNumber,
      voucherType: noteType,
      voucherDate,
      description: description || `${noteType} for customer return`,
      totalAmount: inventoryMoney(totalRefundAmount),
      currency: lockedPosCurrency.currency,
      exchangeRate: lockedPosCurrency.exchangeRate,
    })
    .returning();

  // The lines are collected in posting order and written once, by the posting
  // engine's entry writer, after the stock has moved.
  const entries: NoteEntry[] = [
    noteCashEntry({ noteType, cashAccountId, cashAccountType, totalRefundAmount, currency: lockedPosCurrency }),
  ];

  // Resolve once per note. The old route queried for an account inside the
  // item loop and silently skipped the inventory leg when none existed,
  // which produced live unbalanced Credit/Debit Notes.
  const inventoryAccount = await getOrCreateInventoryControlAccount(tx, companyId);
  let documentValue = toInventoryDecimal(0);
  let subLedgerValue = toInventoryDecimal(0);

  for (const item of items) {
    const prepareCreditLine = async () => {
      const { stockItemId, locationId, quantity, refundRate: itemRefundRate, inventoryCost: itemInventoryCost } = item;
      const qty = toInventoryDecimal(quantity);
      const refundRateVal = toInventoryDecimal(itemRefundRate);
      const inventoryCostVal = toInventoryDecimal(itemInventoryCost);
      const inventoryValue = multiplyInventoryValues(qty, inventoryCostVal);

      const [location] = await tx
        .select()
        .from(locations)
        .where(and(eq(locations.id, locationId), eq(locations.companyId, companyId)));
      if (!location) throw new Error(`Location ${locationId} not found`);

      // Wave 11: the note's Inventory line is the value the sub-ledger moved.
      const moved = await applyNoteLineInventoryTx(tx, {
        companyId,
        noteType,
        voucherId: createdVoucher.id,
        locationId,
        stockItemId,
        quantity: qty,
        inventoryCost: inventoryCostVal,
      });
      subLedgerValue = subLedgerValue.plus(moved.valueMoved);

      if (!qty.isZero()) {
        await postStockMovementTx(
          tx,
          {
            companyId,
            stockItemId,
            kind: noteType === "Credit Note" ? "receipt" : "issue",
            quantity: inventoryQuantity(qty),
            unitCost: inventoryUnitCost(inventoryCostVal),
            fromLocationId: noteType === "Credit Note" ? null : locationId,
            toLocationId: noteType === "Credit Note" ? locationId : null,
            occurredAt: new Date().toISOString(),
            source: {
              sourceType: noteType === "Credit Note" ? "credit-note" : "debit-note",
              sourceId: String(createdVoucher.id),
              idempotencyKey: `${noteType === "Credit Note" ? "credit-note" : "debit-note"}:${createdVoucher.id}:${stockItemId}:${locationId}`,
            },
            allowNegativeStock: true,
          },
          canonicalStockMovementAdapter
        );
      }

      documentValue = addInventoryValues(documentValue, inventoryValue);
      entries.push(noteInventoryEntry(noteType, inventoryAccount.id, moved.valueMoved));

      await tx.insert(creditNoteItems).values({
        voucherId: createdVoucher.id,
        stockItemId,
        locationId,
        quantity: inventoryQuantity(qty),
        rate: inventoryUnitCost(refundRateVal),
        inventoryCost: inventoryUnitCost(inventoryCostVal),
        totalValue: inventoryMoney(multiplyInventoryValues(qty, refundRateVal)),
        valueMoved: inventoryMoney(moved.valueMoved),
      });
    };
    await prepareCreditLine();
  }
  entries.push(
    ...(await noteClosingEntriesTx(tx, {
      companyId,
      noteType,
      documentValue,
      subLedgerValue,
      variance: subtractInventoryValues(totalRefundAmount, totalInventoryValue),
    }))
  );
  await replaceVoucherEntriesTx(tx, createdVoucher.id, entries);

  // Wave 16 (B): audited in the creating transaction.
  const auditItems = await tx
    .select({
      stockItemId: creditNoteItems.stockItemId,
      stockItemName: stockItems.name,
      code: stockItems.code,
      sourceLocationId: creditNoteItems.locationId,
      sourceLocationName: locations.name,
      quantity: creditNoteItems.quantity,
      rate: creditNoteItems.rate,
      totalAmount: creditNoteItems.totalValue,
    })
    .from(creditNoteItems)
    .leftJoin(stockItems, eq(creditNoteItems.stockItemId, stockItems.id))
    .leftJoin(locations, eq(creditNoteItems.locationId, locations.id))
    .where(eq(creditNoteItems.voucherId, createdVoucher.id));

  await logAudit(
    {
      userId: actor.userId,
      username: actor.username,
      companyId,
      action: "create",
      tableName: "vouchers",
      recordId: createdVoucher.id,
      recordIdentifier: createdVoucher.voucherNumber,
      changes: {
        voucherType: { old: null, new: noteType },
        date: { old: null, new: voucherDate },
        totalAmount: { old: null, new: inventoryMoney(totalRefundAmount) },
        itemCount: { old: null, new: auditItems.length },
        items: { new: auditItems },
        cashAccount: { old: null, new: cashAccountId },
      },
    },
    tx
  );

  return createdVoucher;
}

function calculateRefundTotals(items: CreditNoteLineBody[]) {
  let totalRefundAmount = toInventoryDecimal(0);
  let totalInventoryValue = toInventoryDecimal(0);
  for (const item of items) {
    const qty = toInventoryDecimal(item.quantity);
    const refundRate = toInventoryDecimal(item.refundRate || item.rate);
    const inventoryCost = toInventoryDecimal(item.inventoryCost || item.rate);
    if (!qty.isPositive()) throw new HttpError(400, "Invalid quantity for item");
    if (refundRate.isNegative()) throw new HttpError(400, "Invalid refund rate for item");
    totalRefundAmount = addInventoryValues(totalRefundAmount, multiplyInventoryValues(qty, refundRate));
    totalInventoryValue = addInventoryValues(totalInventoryValue, multiplyInventoryValues(qty, inventoryCost));
  }
  return { totalRefundAmount, totalInventoryValue };
}

function validateCreditItem(item: CreditNoteLineBody) {
  if (!item.stockItemId || isNaN(Number(item.stockItemId))) {
    throw new HttpError(400, `Invalid stockItemId: ${item.stockItemId}`);
  }
  if (!item.locationId || isNaN(Number(item.locationId))) {
    throw new HttpError(400, `Invalid locationId for item ${item.stockItemId}: ${item.locationId}`);
  }
  const qty = toInventoryDecimal(item.quantity);
  if (!qty.isFinite() || !qty.isPositive()) {
    throw new HttpError(400, `Invalid quantity for item ${item.stockItemId}: ${item.quantity}`);
  }
}
