// Extracted from ./CashBankReconciliation.tsx
import { type BookEntry } from "./CashBankReconciliationTypes";
import { cashBankReconciliationText } from "@/i18n/catalog/cash-bank-reconciliation";

/** Reconciliation status of a posted voucher movement. */
export function bookEntryStatus(item: BookEntry) {
  return !item.currencyVerified
    ? cashBankReconciliationText("cash-bank-reconciliation.fxUnverified")
    : item.matched
      ? cashBankReconciliationText("cash-bank-reconciliation.matched")
      : item.eligible
        ? cashBankReconciliationText("cash-bank-reconciliation.uncleared")
        : cashBankReconciliationText("cash-bank-reconciliation.otherCurrency");
}
