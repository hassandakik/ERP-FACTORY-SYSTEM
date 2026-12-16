import { createHash } from "node:crypto";
import Decimal from "decimal.js";
import { z } from "zod";
import {
  normalizeCurrencyCode,
  normalizeVoucherEntryAmounts,
  validateHistoricalRate,
} from "../../accounting/currencyAmounts";
import { money, pendingSackReceiptSchema } from "./pendingSackStoredMetadata";
const hash = (value: unknown) => createHash("sha256").update(JSON.stringify(value)).digest("hex");
type ReceiptInput = z.infer<typeof pendingSackReceiptSchema>;
function receiptCurrency(input: ReceiptInput) {
  const parsedDate = new Date(input.invoiceDate + "T00:00:00Z");
  if (!Number.isFinite(parsedDate.getTime()) || parsedDate.toISOString().slice(0, 10) !== input.invoiceDate) {
    throw new Error("Invalid invoice date");
  }
  const currency = normalizeCurrencyCode(input.currency);
  const rate = (
    currency === "USD"
      ? new Decimal(1)
      : validateHistoricalRate(input.exchangeRate, "Supplier invoice currency units per USD")
  ).toDecimalPlaces(6, Decimal.ROUND_HALF_UP);
  if (!rate.isFinite() || rate.lte(0) || rate.gte("100000000000000")) {
    throw new Error("Unsupported sack exchange rate");
  }
  const totalCost = new Decimal(input.totalCost).toFixed(6);
  const rateString = rate.toFixed(6);
  const fingerprint = hash({ ...input, currency, exchangeRate: rateString, totalCost });
  return { currency, totalCost, rateString, fingerprint };
}

export function receiptAmounts(input: ReceiptInput) {
  const { currency, totalCost, rateString, fingerprint } = receiptCurrency(input);
  const amounts = (debit: boolean) =>
    normalizeVoucherEntryAmounts({
      transactionCurrency: currency,
      baseCurrency: "USD",
      transactionDebitAmount: debit ? totalCost : "0",
      transactionCreditAmount: debit ? "0" : totalCost,
      historicalRate: rateString,
    });
  const hasCost = new Decimal(totalCost).gt(0);
  const debit = hasCost ? amounts(true) : null;
  const credit = hasCost ? amounts(false) : null;
  const baseTotal = debit?.baseDebitAmount ?? "0.000000";
  if (!money.safeParse(baseTotal).success) throw new Error("Sack value exceeds supported base ledger precision");
  if (new Decimal(totalCost).gt(0) && new Decimal(baseTotal).toDecimalPlaces(2).isZero()) {
    throw new Error("Sack value is below supported ledger precision");
  }
  return { currency, totalCost, rateString, fingerprint, debit, credit, baseTotal };
}
