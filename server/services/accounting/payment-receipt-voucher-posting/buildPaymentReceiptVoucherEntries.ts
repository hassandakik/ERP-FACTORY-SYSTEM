// Extracted from ./paymentReceiptVoucherPosting.ts
import { normalizeVoucherEntryAmounts } from "../currencyAmounts";
import type { computePaymentReceiptVoucherTotals } from "./computePaymentReceiptVoucherTotals";

export async function buildPaymentReceiptVoucherEntries({
  buildAccountField,
  paymentAccountType,
  paymentAccountId,
  entries,
  notes,
  vCurrency,
  vRateRaw,
  voucherType,
}: Pick<
  ReturnType<typeof computePaymentReceiptVoucherTotals>,
  | "buildAccountField"
  | "paymentAccountType"
  | "paymentAccountId"
  | "entries"
  | "notes"
  | "vCurrency"
  | "vRateRaw"
  | "voucherType"
>) {
  const voucherEntriesToCreate = [];

  // Pre-compute the payment-account field once (same for every entry)
  const paymentAccountField = await buildAccountField(paymentAccountType, paymentAccountId);

  // Create entries based on voucher type.
  // Each entry amount is the original transaction-currency (CFA) value as typed.
  // normalizeVoucherEntryAmounts() converts it to historical base (USD) for
  // debitAmount / creditAmount (backward-compat columns) and fills all new fields.
  for (const entry of entries) {
    const amount = String(entry.amount);
    const narration = notes || null;

    const entryAccountField = await buildAccountField(entry.accountType, entry.accountId);

    const isLiabilityPaymentAccount =
      paymentAccountType === "supplier" ||
      paymentAccountType === "factorySupplier" ||
      paymentAccountType === "employee";

    // Normalize the transaction amount once per entry (DR side and CR side).
    // normDR: this entry carries the debit leg; normCR: the credit leg.
    const normDR = normalizeVoucherEntryAmounts({
      transactionCurrency: vCurrency,
      baseCurrency: "USD",
      transactionDebitAmount: amount,
      transactionCreditAmount: "0",
      historicalRate: vRateRaw,
    });
    const normCR = normalizeVoucherEntryAmounts({
      transactionCurrency: vCurrency,
      baseCurrency: "USD",
      transactionDebitAmount: "0",
      transactionCreditAmount: amount,
      historicalRate: vRateRaw,
    });

    if (voucherType === "Payment") {
      if (isLiabilityPaymentAccount) {
        // Payment from liability account (supplier/employee):
        // DR payment account (reduce liability)
        // CR contra account
        voucherEntriesToCreate.push({
          ...paymentAccountField,
          debitAmount: normDR.debitAmount,
          creditAmount: normDR.creditAmount,
          transactionCurrency: normDR.transactionCurrency,
          transactionDebitAmount: normDR.transactionDebitAmount,
          transactionCreditAmount: normDR.transactionCreditAmount,
          baseDebitAmount: normDR.baseDebitAmount,
          baseCreditAmount: normDR.baseCreditAmount,
          historicalExchangeRate: normDR.historicalExchangeRate,
          rateConvention: normDR.rateConvention,
          narration,
        });
        voucherEntriesToCreate.push({
          ...entryAccountField,
          debitAmount: normCR.debitAmount,
          creditAmount: normCR.creditAmount,
          transactionCurrency: normCR.transactionCurrency,
          transactionDebitAmount: normCR.transactionDebitAmount,
          transactionCreditAmount: normCR.transactionCreditAmount,
          baseDebitAmount: normCR.baseDebitAmount,
          baseCreditAmount: normCR.baseCreditAmount,
          historicalExchangeRate: normCR.historicalExchangeRate,
          rateConvention: normCR.rateConvention,
          narration,
        });
      } else {
        // Payment from asset account (cash/bank/ledger):
        // DR contra account (expense/asset purchased)
        // CR payment account (cash goes out)
        voucherEntriesToCreate.push({
          ...entryAccountField,
          debitAmount: normDR.debitAmount,
          creditAmount: normDR.creditAmount,
          transactionCurrency: normDR.transactionCurrency,
          transactionDebitAmount: normDR.transactionDebitAmount,
          transactionCreditAmount: normDR.transactionCreditAmount,
          baseDebitAmount: normDR.baseDebitAmount,
          baseCreditAmount: normDR.baseCreditAmount,
          historicalExchangeRate: normDR.historicalExchangeRate,
          rateConvention: normDR.rateConvention,
          narration,
        });
        voucherEntriesToCreate.push({
          ...paymentAccountField,
          debitAmount: normCR.debitAmount,
          creditAmount: normCR.creditAmount,
          transactionCurrency: normCR.transactionCurrency,
          transactionDebitAmount: normCR.transactionDebitAmount,
          transactionCreditAmount: normCR.transactionCreditAmount,
          baseDebitAmount: normCR.baseDebitAmount,
          baseCreditAmount: normCR.baseCreditAmount,
          historicalExchangeRate: normCR.historicalExchangeRate,
          rateConvention: normCR.rateConvention,
          narration,
        });
      }
    } else {
      if (isLiabilityPaymentAccount) {
        // Receipt into liability account (supplier/employee):
        // DR contra account (source, e.g. loans)
        // CR payment account (increase liability)
        voucherEntriesToCreate.push({
          ...entryAccountField,
          debitAmount: normDR.debitAmount,
          creditAmount: normDR.creditAmount,
          transactionCurrency: normDR.transactionCurrency,
          transactionDebitAmount: normDR.transactionDebitAmount,
          transactionCreditAmount: normDR.transactionCreditAmount,
          baseDebitAmount: normDR.baseDebitAmount,
          baseCreditAmount: normDR.baseCreditAmount,
          historicalExchangeRate: normDR.historicalExchangeRate,
          rateConvention: normDR.rateConvention,
          narration,
        });
        voucherEntriesToCreate.push({
          ...paymentAccountField,
          debitAmount: normCR.debitAmount,
          creditAmount: normCR.creditAmount,
          transactionCurrency: normCR.transactionCurrency,
          transactionDebitAmount: normCR.transactionDebitAmount,
          transactionCreditAmount: normCR.transactionCreditAmount,
          baseDebitAmount: normCR.baseDebitAmount,
          baseCreditAmount: normCR.baseCreditAmount,
          historicalExchangeRate: normCR.historicalExchangeRate,
          rateConvention: normCR.rateConvention,
          narration,
        });
      } else {
        // Receipt into asset account (cash/bank/ledger):
        // DR payment account (cash comes in)
        // CR contra account (income/liability)
        voucherEntriesToCreate.push({
          ...paymentAccountField,
          debitAmount: normDR.debitAmount,
          creditAmount: normDR.creditAmount,
          transactionCurrency: normDR.transactionCurrency,
          transactionDebitAmount: normDR.transactionDebitAmount,
          transactionCreditAmount: normDR.transactionCreditAmount,
          baseDebitAmount: normDR.baseDebitAmount,
          baseCreditAmount: normDR.baseCreditAmount,
          historicalExchangeRate: normDR.historicalExchangeRate,
          rateConvention: normDR.rateConvention,
          narration,
        });
        voucherEntriesToCreate.push({
          ...entryAccountField,
          debitAmount: normCR.debitAmount,
          creditAmount: normCR.creditAmount,
          transactionCurrency: normCR.transactionCurrency,
          transactionDebitAmount: normCR.transactionDebitAmount,
          transactionCreditAmount: normCR.transactionCreditAmount,
          baseDebitAmount: normCR.baseDebitAmount,
          baseCreditAmount: normCR.baseCreditAmount,
          historicalExchangeRate: normCR.historicalExchangeRate,
          rateConvention: normCR.rateConvention,
          narration,
        });
      }
    }
  }
  return { voucherEntriesToCreate };
}
