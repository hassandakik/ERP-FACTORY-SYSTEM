// Extracted from ./CashBankReconciliation.tsx
import { type BookEntry } from "./CashBankReconciliationTypes";

/** Reconciliation status of a posted voucher movement. */
export function bookEntryStatus(item: BookEntry) {
  return !item.currencyVerified
    ? "FX unverified"
    : item.matched
      ? "Matched"
      : item.eligible
        ? "Uncleared"
        : "Other currency";
}
