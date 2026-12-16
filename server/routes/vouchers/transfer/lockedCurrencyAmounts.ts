// Extracted from ./with-entries-parts.ts
import { normalizeVoucherEntryAmounts } from "../../../services/accounting/currencyAmounts";

export function lockedCurrencyAmounts(norm: ReturnType<typeof normalizeVoucherEntryAmounts>) {
  return {
    transactionCurrency: norm.transactionCurrency,
    transactionDebitAmount: norm.transactionDebitAmount,
    transactionCreditAmount: norm.transactionCreditAmount,
    baseDebitAmount: norm.baseDebitAmount,
    baseCreditAmount: norm.baseCreditAmount,
    historicalExchangeRate: norm.historicalExchangeRate,
    rateConvention: norm.rateConvention,
    debitAmount: norm.debitAmount,
    creditAmount: norm.creditAmount,
  };
}
