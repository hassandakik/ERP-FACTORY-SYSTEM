// Extracted from ./voucherWithEntriesCreate.ts
import { getErrorMessage } from "../../../lib/httpHandlers";
import { toMoney } from "../../../lib/money";
import { PostingValidationError } from "../centralPostingEngine";
import { normalizeVoucherEntryAmounts } from "../currencyAmounts";
import type { ManualVoucherEntryAmountInput } from "../manualVoucherEntryValidation";

export type RequestValue = number | string | null | undefined;
/** One line as received (validated by the route's schema). */
export interface VoucherWithEntriesLine extends ManualVoucherEntryAmountInput {
  ledgerAccountId?: RequestValue;
  bankAccountId?: RequestValue;
  fixedAssetId?: RequestValue;
  supplierId?: RequestValue;
  employeeId?: RequestValue;
  customerId?: RequestValue;
  factorySupplierId?: RequestValue;
  debitAmount?: RequestValue;
  creditAmount?: RequestValue;
  narration?: string | null;
  transactionCurrency?: string | null;
  transactionDebitAmount?: RequestValue;
  transactionCreditAmount?: RequestValue;
  baseDebitAmount?: RequestValue;
  baseCreditAmount?: RequestValue;
  historicalExchangeRate?: RequestValue;
  rateConvention?: string | null;
}
/**
 * Normalize the dual-currency fields of one line. A caller that already provides
 * transactionCurrency (new multi-currency frontend) is used as-is; otherwise the
 * fields derive from the voucher's currency and rate.
 */
export function dualCurrencyFields(
  entry: VoucherWithEntriesLine,
  voucherCurrency: string,
  voucherHistoricalRate: string | null
): Record<string, unknown> {
  if (voucherCurrency === "ZMW") {
    // ZMW voucher lines are supplied in native Kwacha. Rebuild every
    // historical USD/base field on the server; never trust caller
    // supplied base fields, rate conventions, or a currency mismatch.
    if (entry.transactionCurrency && String(entry.transactionCurrency).toUpperCase() !== "ZMW") {
      throw new PostingValidationError(
        "POSTING_CURRENCY_INVALID",
        "A ZMW voucher cannot contain an unconverted non-ZMW line."
      );
    }
    const norm = normalizeVoucherEntryAmounts(zmwEntryAmounts(entry, voucherHistoricalRate));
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
  if (!entry.transactionCurrency) {
    try {
      const debitAmt = String(entry.debitAmount || "0");
      const creditAmt = String(entry.creditAmount || "0");
      if (toMoney(debitAmt).plus(toMoney(creditAmt)).gt(0)) {
        const norm = normalizeVoucherEntryAmounts({
          transactionCurrency: voucherCurrency,
          baseCurrency: "USD",
          transactionDebitAmount: debitAmt,
          transactionCreditAmount: creditAmt,
          historicalRate: voucherHistoricalRate,
        });
        return {
          transactionCurrency: norm.transactionCurrency,
          transactionDebitAmount: norm.transactionDebitAmount,
          transactionCreditAmount: norm.transactionCreditAmount,
          baseDebitAmount: norm.baseDebitAmount,
          baseCreditAmount: norm.baseCreditAmount,
          historicalExchangeRate: norm.historicalExchangeRate,
          rateConvention: norm.rateConvention,
        };
      }
    } catch (normErr: unknown) {
      // A USD entry without a company rate can still post its amounts
      // as-is. A foreign-currency entry cannot: without a rate its
      // amount would be stored as if it were USD.
      if (voucherCurrency.toUpperCase() !== "USD") {
        throw new PostingValidationError(
          "POSTING_EXCHANGE_RATE_REQUIRED",
          `Cannot post a ${voucherCurrency} voucher without a valid exchange rate: ${getErrorMessage(normErr)}`
        );
      }
    }
    return {};
  }
  // Caller provided full dual-currency data (new frontend)
  return storedCurrencyFields(entry);
}

function zmwEntryAmounts(entry: VoucherWithEntriesLine, voucherHistoricalRate: string | null) {
  return {
    transactionCurrency: "ZMW",
    baseCurrency: "USD",
    transactionDebitAmount: String(entry.transactionDebitAmount ?? entry.debitAmount ?? "0"),
    transactionCreditAmount: String(entry.transactionCreditAmount ?? entry.creditAmount ?? "0"),
    historicalRate: voucherHistoricalRate,
  };
}

function storedCurrencyFields(entry: VoucherWithEntriesLine) {
  return {
    transactionCurrency: entry.transactionCurrency,
    transactionDebitAmount: entry.transactionDebitAmount ?? null,
    transactionCreditAmount: entry.transactionCreditAmount ?? null,
    baseDebitAmount: entry.baseDebitAmount ?? null,
    baseCreditAmount: entry.baseCreditAmount ?? null,
    historicalExchangeRate: entry.historicalExchangeRate ?? null,
    rateConvention: entry.rateConvention ?? null,
  };
}
