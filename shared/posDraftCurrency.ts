import Decimal from "decimal.js";
import { getCurrencyDisplayMetadata, isSupportedAccountingCurrency } from "./currencyCatalog";
import { defined } from "./defined";

/** Metadata is nullable for legacy unposted drafts, never inferred from prices. */
export type DraftCurrencyMetadata = { currencyCode: string | null; exchangeRate: string | null };

export function draftCurrencyMetadata(code: unknown, rate: unknown): DraftCurrencyMetadata | null {
  if (code == null) return rate == null ? { currencyCode: null, exchangeRate: null } : null;
  if (typeof code !== "string" || !isSupportedAccountingCurrency(code)) return null;
  if (code === "USD") return { currencyCode: code, exchangeRate: null };
  const exchangeRate = parseDraftQuote(rate);
  return exchangeRate === null ? null : { currencyCode: code, exchangeRate };
}

function parseDraftQuote(rate: unknown): string | null {
  if (typeof rate !== "number" && typeof rate !== "string") return null;
  try {
    const quote = new Decimal(rate).toDecimalPlaces(10, Decimal.ROUND_HALF_UP);
    if (!quote.isFinite() || !quote.gt(0) || quote.gte("10000000000")) return null;
    return quote.toFixed(10);
  } catch {
    return null;
  }
}

function validateDraftCurrencyPair(source: string, target: string): void {
  if (!isSupportedAccountingCurrency(source) || !isSupportedAccountingCurrency(target)) {
    throw new Error("Unsupported draft currency.");
  }
  if (source !== target && source !== "USD" && target !== "USD") {
    throw new Error("The draft currency does not match this company's viewing currency.");
  }
}

function validateDraftQuote(source: string, target: string, currentQuote: number | null): void {
  if (
    (source !== "USD" || target !== "USD") &&
    (!currentQuote || !Number.isFinite(currentQuote) || currentQuote <= 0)
  ) {
    throw new Error("An approved exchange rate is required to open this draft.");
  }
}

/** Drafts are unposted: use the selected sale date's approved quote, not a
 * historical posting rate. Retain exact native prices when source equals view. */
export function projectDraftPrice(
  value: string | number,
  source: string,
  target: string,
  currentQuote: number | null
): { rate: number; rateUSD: number } {
  validateDraftCurrencyPair(source, target);
  const unit = new Decimal(value);
  if (!unit.isFinite() || unit.lt(0)) throw new Error("Invalid draft price.");
  validateDraftQuote(source, target, currentQuote);
  const usd = source === "USD" ? unit : unit.div(defined(currentQuote, "approved exchange rate"));
  const display =
    source === target
      ? unit
      : target === "USD"
        ? usd
        : usd
            .times(defined(currentQuote, "approved exchange rate"))
            .toDecimalPlaces(getCurrencyDisplayMetadata(target).fractionDigits, Decimal.ROUND_HALF_UP);
  return { rate: display.toNumber(), rateUSD: usd.toNumber() };
}
