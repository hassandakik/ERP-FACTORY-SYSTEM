// Extracted from ./voucherReversal.ts
import type { VoucherEntryInsertFields } from "./account/accountingTypes";
import type { LockedVoucherEntryRow } from "./voucherReversalTypes";

export function swapAmounts(entry: LockedVoucherEntryRow): VoucherEntryInsertFields {
  return {
    ledgerAccountId: entry.ledgerAccountId ?? null,
    bankAccountId: entry.bankAccountId ?? null,
    fixedAssetId: entry.fixedAssetId ?? null,
    supplierId: entry.supplierId ?? null,
    employeeId: entry.employeeId ?? null,
    customerId: entry.customerId ?? null,
    factorySupplierId: entry.factorySupplierId ?? null,
    debitAmount: String(entry.creditAmount ?? "0"),
    creditAmount: String(entry.debitAmount ?? "0"),
    narration: entry.narration ?? null,
    transactionCurrency: entry.transactionCurrency ?? null,
    transactionDebitAmount: entry.transactionCreditAmount == null ? null : String(entry.transactionCreditAmount),
    transactionCreditAmount: entry.transactionDebitAmount == null ? null : String(entry.transactionDebitAmount),
    baseDebitAmount: entry.baseCreditAmount == null ? null : String(entry.baseCreditAmount),
    baseCreditAmount: entry.baseDebitAmount == null ? null : String(entry.baseDebitAmount),
    historicalExchangeRate: entry.historicalExchangeRate == null ? null : String(entry.historicalExchangeRate),
    rateConvention: entry.rateConvention ?? null,
  };
}
