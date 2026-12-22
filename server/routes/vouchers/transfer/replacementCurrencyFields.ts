// Extracted from ./with-entries-parts.ts
import { normalizeVoucherEntryAmounts } from "../../../services/accounting/currencyAmounts";
import { toMoney } from "../../../lib/money";
import { validateVoucherWithEntriesUpdate } from "./validateVoucherWithEntriesUpdate";
import { lockedCurrencyAmounts } from "./lockedCurrencyAmounts";

export function replacementCurrencyFields(
  entry: Awaited<ReturnType<typeof validateVoucherWithEntriesUpdate>>["entries"][number],
  editVoucherCurrency: string,
  editVoucherRate: string | null
): Record<string, unknown> {
  let dualCurrencyFields: Record<string, unknown> = {};
  if (editVoucherCurrency === "ZMW") {
    return lockedZmwFields(entry, editVoucherRate);
  }
  if (entry.transactionCurrency) {
    return transactionFields(entry, editVoucherRate);
  }
  if (editVoucherCurrency !== "USD" && editVoucherRate) {
    try {
      const debitAmt = String(entry.debitAmount || "0");
      const creditAmt = String(entry.creditAmount || "0");
      if (toMoney(debitAmt).plus(toMoney(creditAmt)).greaterThan(0)) {
        const norm = normalizeVoucherEntryAmounts({
          transactionCurrency: editVoucherCurrency,
          baseCurrency: "USD",
          transactionDebitAmount: debitAmt,
          transactionCreditAmount: creditAmt,
          historicalRate: editVoucherRate,
        });
        dualCurrencyFields = {
          transactionCurrency: norm.transactionCurrency,
          transactionDebitAmount: norm.transactionDebitAmount,
          transactionCreditAmount: norm.transactionCreditAmount,
          baseDebitAmount: norm.baseDebitAmount,
          baseCreditAmount: norm.baseCreditAmount,
          historicalExchangeRate: norm.historicalExchangeRate,
          rateConvention: norm.rateConvention,
        };
      }
    } catch {
      // Non-fatal.
    }
  }
  return dualCurrencyFields;
}

function lockedZmwFields(entry: Parameters<typeof replacementCurrencyFields>[0], editVoucherRate: string | null) {
  // The old edit UI uses debitAmount/creditAmount as native entry
  // amounts. Never let a request validate one amount, but post an
  // unrelated transactionDebitAmount/transactionCreditAmount.
  if (
    (entry.transactionDebitAmount != null && !toMoney(entry.transactionDebitAmount).eq(toMoney(entry.debitAmount))) ||
    (entry.transactionCreditAmount != null && !toMoney(entry.transactionCreditAmount).eq(toMoney(entry.creditAmount)))
  ) {
    throw new Error("ZMW voucher base/transaction amount conflict; reload the original currency amounts.");
  }
  if (entry.transactionCurrency && String(entry.transactionCurrency).toUpperCase() !== "ZMW") {
    throw new Error("ZMW voucher entry currency must match its original voucher currency.");
  }
  // Build both native and base amounts from the locked original rate
  // and typed native amounts. Untrusted base/rate inputs cannot alter it.
  const norm = normalizeVoucherEntryAmounts({
    transactionCurrency: "ZMW",
    baseCurrency: "USD",
    transactionDebitAmount: String(entry.debitAmount ?? "0"),
    transactionCreditAmount: String(entry.creditAmount ?? "0"),
    historicalRate: editVoucherRate,
  });
  return lockedCurrencyAmounts(norm);
}

function transactionFields(entry: Parameters<typeof replacementCurrencyFields>[0], editVoucherRate: string | null) {
  let dualCurrencyFields: Record<string, unknown> = {};
  try {
    const norm = normalizeVoucherEntryAmounts({
      transactionCurrency: entry.transactionCurrency,
      baseCurrency: "USD",
      transactionDebitAmount: String(entry.debitAmount || "0"),
      transactionCreditAmount: String(entry.creditAmount || "0"),
      historicalRate: entry.historicalExchangeRate ? String(entry.historicalExchangeRate) : editVoucherRate,
    });
    dualCurrencyFields = {
      transactionCurrency: norm.transactionCurrency,
      transactionDebitAmount: norm.transactionDebitAmount,
      transactionCreditAmount: norm.transactionCreditAmount,
      baseDebitAmount: norm.baseDebitAmount,
      baseCreditAmount: norm.baseCreditAmount,
      historicalExchangeRate: norm.historicalExchangeRate,
      rateConvention: norm.rateConvention,
    };
  } catch {
    // Non-fatal: entry will be stored with legacy columns only.
  }
  return dualCurrencyFields;
}
