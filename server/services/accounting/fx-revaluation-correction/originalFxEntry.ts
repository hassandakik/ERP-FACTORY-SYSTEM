import Decimal from "decimal.js";
import type { VoucherEntryInsertFields } from "../account/accountingTypes";
import { FX_REVALUATION_RATE_CONVENTION } from "../fxRevaluationPosting";
import type { loadFxCorrectionSource } from "./loadFxCorrectionSource";

export type FxSource = Awaited<ReturnType<typeof loadFxCorrectionSource>>;

export function originalFxEntry(
  sourceLine: FxSource["originalEntries"][number],
  debit: Decimal,
  credit: Decimal
): VoucherEntryInsertFields {
  return {
    ...(sourceLine.ledger_account_id != null ? { ledgerAccountId: sourceLine.ledger_account_id } : {}),
    ...(sourceLine.bank_account_id != null ? { bankAccountId: sourceLine.bank_account_id } : {}),
    ...(sourceLine.customer_id != null ? { customerId: sourceLine.customer_id } : {}),
    debitAmount: debit.toFixed(2),
    creditAmount: credit.toFixed(2),
    baseDebitAmount: debit.toFixed(2),
    baseCreditAmount: credit.toFixed(2),
    transactionCurrency: sourceLine.transaction_currency,
    transactionDebitAmount: "0",
    transactionCreditAmount: "0",
    historicalExchangeRate: sourceLine.historical_exchange_rate,
    rateConvention: FX_REVALUATION_RATE_CONVENTION,
    narration: sourceLine.narration ?? "FX revaluation amount correction",
  };
}
