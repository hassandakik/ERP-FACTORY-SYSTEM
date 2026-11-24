import Decimal from "decimal.js";
import { canonicalMonetaryCurrency } from "../accounting/monetaryFxValuationCore";
import type { MonetaryRate } from "../accounting/monetaryFxRates";
import { ReportSourceError } from "@shared/reportBuilder/dataSources";

const fail = (message: string): never => {
  throw new ReportSourceError("SOURCE_CONTRACT", message);
};
const D = Decimal.clone({ precision: 100, rounding: Decimal.ROUND_HALF_UP });
export function validateDatedQuote(
  quote: MonetaryRate | null,
  currency: string,
  day: string,
  maxAge: number
): MonetaryRate {
  if (
    !quote ||
    quote.currency !== currency ||
    quote.baseCurrency !== "USD" ||
    !["IDENTITY", "DIRECT_RECORDED", "INVERSE_RECORDED"].includes(quote.source) ||
    !/^\d{4}-\d{2}-\d{2}$/.test(quote.effectiveDate) ||
    quote.effectiveDate > day ||
    (currency !== "USD" &&
      (quote.source === "IDENTITY" || !Number.isSafeInteger(quote.rateId) || Number(quote.rateId) <= 0))
  ) {
    return fail("Missing, future or invalid stored FX rate");
  }
  const date = Date.parse(quote.effectiveDate + "T00:00:00Z");
  const age = (Date.parse(day + "T00:00:00Z") - date) / 86400000;
  if (
    !Number.isFinite(age) ||
    new Date(date).toISOString().slice(0, 10) !== quote.effectiveDate ||
    age < 0 ||
    age > maxAge
  ) {
    return fail("Stored FX rate exceeds allowed age");
  }
  const rate = quote.source === "DIRECT_RECORDED" ? quote.rateUnitPerBase : quote.rateBasePerUnit;
  if (!/^\d+(\.\d+)?$/.test(rate) || !new D(rate).gt(0)) return fail("Invalid stored FX rate");
  return quote;
}
export function translateClosing(native: Record<string, string>, quotes: ReadonlyMap<string, MonetaryRate>): string {
  let total = new D(0);
  for (const [currency, raw] of Object.entries(native)) {
    if (canonicalMonetaryCurrency(currency) !== currency || !/^-?\d+(\.\d+)?$/.test(raw) || raw.length > 60)
      return fail("Invalid native monetary evidence");
    const amount = new D(raw);
    if (currency === "USD") {
      total = total.plus(amount);
      continue;
    }
    const quote = quotes.get(currency);
    if (!quote || quote.currency !== currency || !["DIRECT_RECORDED", "INVERSE_RECORDED"].includes(quote.source))
      return fail("Missing or invalid stored rate for native balance");
    total = total.plus(
      quote.source === "DIRECT_RECORDED" ? amount.div(quote.rateUnitPerBase) : amount.times(quote.rateBasePerUnit)
    );
  }
  return total.toDecimalPlaces(6).toFixed(6);
}
