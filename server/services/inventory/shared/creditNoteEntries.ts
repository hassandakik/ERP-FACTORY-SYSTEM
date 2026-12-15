/**
 * The voucher lines of a Credit or Debit Note, built before they are written.
 *
 * A note's create and edit collect these in posting order (cash, one
 * Inventory line per item, the revaluation line, the variance line) and hand
 * them to replaceVoucherEntriesTx, the posting engine's entry writer, once the
 * stock has moved; they no longer insert voucher_entries themselves.
 */
import type Decimal from "decimal.js";
import type { voucherEntries } from "@shared/schema";

import type { DbTransaction } from "../../../db";
import { MoneyDecimal } from "../../../lib/money";
import { systemAccountIdsTx } from "../../accounting/perpetualInventory/linkedJournal";
import type { LockedPosCurrency } from "../../pos/posZmwRatePolicy";
import {
  getOrCreateSalesReturnsAccount,
  normEntryAmounts,
} from "../../../routes/credit-note/getOrCreateSalesReturnsAccount";
import type { NoteType } from "../creditNoteInventory";
import { defined } from "@shared/defined";

/** A note's voucher line before it is written. */
export type NoteEntry = Omit<typeof voucherEntries.$inferInsert, "voucherId">;

/** The cash or bank line: the refund (credit note) or receipt (debit note). */
export function noteCashEntry(params: {
  noteType: string | null;
  // An edit may omit the account (its lines were always rewritten as sent).
  cashAccountId: number | undefined;
  cashAccountType: string | undefined;
  totalRefundAmount: Decimal;
  currency: LockedPosCurrency;
}): NoteEntry {
  const { noteType, totalRefundAmount } = params;
  const zero = new MoneyDecimal(0);
  const amounts = normEntryAmounts(
    noteType === "Debit Note" ? totalRefundAmount : zero,
    noteType === "Credit Note" ? totalRefundAmount : zero,
    params.currency
  );
  const narration = `${noteType} - cash ${noteType === "Credit Note" ? "refund" : "receipt"}`;
  return params.cashAccountType === "bank"
    ? { bankAccountId: params.cashAccountId, ...amounts, narration }
    : { ledgerAccountId: params.cashAccountId, ...amounts, narration };
}

/** One item's Inventory line: the value the sub-ledger moved. */
export function noteInventoryEntry(noteType: string, inventoryAccountId: number, valueMoved: Decimal): NoteEntry {
  return {
    ledgerAccountId: inventoryAccountId,
    ...normEntryAmounts(noteType === "Credit Note" ? valueMoved : 0, noteType === "Debit Note" ? valueMoved : 0),
    narration: `Inventory ${noteType === "Credit Note" ? "restored" : "reduced"} - ${noteType}`,
  };
}

/**
 * The lines after the items: the revaluation line (the document value, Σ
 * quantity × inventory cost, minus what the sub-ledger moved, on the side that
 * balances the Inventory lines) and the variance line (refund minus inventory
 * value, to Sales Returns, from one cent: an exact cent is kept because the
 * deferred voucher guard needs balanced entries). Either is left out when zero.
 */
export async function noteClosingEntriesTx(
  tx: DbTransaction,
  params: {
    companyId: number;
    noteType: NoteType;
    documentValue: Decimal;
    subLedgerValue: Decimal;
    variance: Decimal;
  }
): Promise<NoteEntry[]> {
  const { noteType, variance } = params;
  const zero = new MoneyDecimal(0);
  const entries: NoteEntry[] = [];
  const difference = params.documentValue.minus(params.subLedgerValue).toDecimalPlaces(2);
  if (!difference.isZero()) {
    const code = noteType === "Credit Note" ? "COGS" : "INVENTORY_REVALUATION";
    const accountId = defined(
      (await systemAccountIdsTx(tx, params.companyId, [code])).get(code),
      `${code} system account`
    );
    // A credit note debits Inventory: a shortfall of the sub-ledger is a debit
    // here; a debit note credits Inventory: a shortfall is a credit here.
    const debitSide = noteType === "Credit Note" ? difference.isPositive() : difference.isNegative();
    entries.push({
      ledgerAccountId: accountId,
      ...normEntryAmounts(debitSide ? difference.abs() : zero, debitSide ? zero : difference.abs()),
      narration: `Stock value difference - ${noteType}`,
    });
  }
  if (variance.abs().greaterThanOrEqualTo("0.01")) {
    const salesReturnsAccountId = await getOrCreateSalesReturnsAccount(params.companyId, tx);
    if (salesReturnsAccountId) {
      // A credit note debits a positive variance; a debit note credits it.
      const debitSide = noteType === "Credit Note" ? variance.isPositive() : variance.isNegative();
      entries.push({
        ledgerAccountId: salesReturnsAccountId,
        ...normEntryAmounts(debitSide ? variance.abs() : zero, debitSide ? zero : variance.abs()),
        narration:
          noteType === "Credit Note"
            ? "Variance between refund and inventory cost"
            : "Variance between debit note amount and inventory cost",
      });
    }
  }
  return entries;
}
