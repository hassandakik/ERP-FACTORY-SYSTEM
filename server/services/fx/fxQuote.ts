/**
 * The one exchange-rate convention (audit item 4.5,
 * docs/engineering/exchange-rate-store.md).
 *
 * A rate is an FxQuote: the value exactly as it was stored plus the direction
 * it was stored in. The canonical way to SPEAK about a rate is "currency units
 * per 1 USD" (unitsPerUsd: CFA 605.5, EUR 0.921659), but conversions never go
 * through a derived reciprocal: convertToUsd divides by a rate stored as units
 * per USD and multiplies by a rate stored as USD per unit, so an amount converts
 * exactly as it did when each store had its own arithmetic. USD results are
 * rounded half up to 6 decimals unless the caller asks for another scale.
 *
 * Pure: no database, no lookup, no fallback to 1 for a missing rate.
 */
import Decimal from "decimal.js";

export type FxDirection = "UNITS_PER_USD" | "USD_PER_UNIT";

export interface FxQuote {
  /** Where the value came from: a saved rate table, the identity of USD, or a document's own rate. */
  store: "company" | "factory" | "identity" | "document";
  /** Normalised currency (XOF is CFA). */
  currency: string;
  /** The code as quoted on the stored row (an exact-pair reader's key). */
  quotedCurrency: string;
  direction: FxDirection;
  /** The stored value, unchanged (text from numeric). */
  storedRate: string;
  effectiveDate: string;
  /** manual / auto / archived for factory rates, "company" for company rates. */
  source: string;
  rateId: number | null;
  createdAt: string | null;
}

export class FxQuoteError extends Error {
  constructor(
    public readonly code: string,
    message: string
  ) {
    super(message);
    this.name = "FxQuoteError";
  }
}

function positive(value: string | number, context: string): Decimal {
  const rate = new Decimal(String(value));
  if (!rate.isFinite() || rate.lte(0)) throw new FxQuoteError("FX_RATE_INVALID", `${context}: rate must be positive`);
  return rate;
}

function finite(value: string | number, context: string): Decimal {
  const amount = new Decimal(String(value));
  if (!amount.isFinite()) throw new FxQuoteError("FX_AMOUNT_INVALID", `${context}: amount must be finite`);
  return amount;
}

export function normalizeFxCurrency(code: string | null | undefined): string {
  const upper = String(code || "USD")
    .trim()
    .toUpperCase();
  return upper === "XOF" ? "CFA" : upper;
}

/** USD itself: 1 either way. */
export function identityQuote(effectiveDate: string): FxQuote {
  return {
    store: "identity",
    currency: "USD",
    quotedCurrency: "USD",
    direction: "UNITS_PER_USD",
    storedRate: "1",
    effectiveDate,
    source: "identity",
    rateId: null,
    createdAt: null,
  };
}

/**
 * A rate recorded on a document (a voucher header, a container, a payment):
 * historic facts stay on their documents and are read with the same
 * convention. ERP voucher headers hold units per USD; Factory documents
 * (`fx_rate_to_usd` columns) hold USD per unit.
 */
export function documentQuote(
  currency: string,
  storedRate: string | number,
  direction: FxDirection,
  effectiveDate = ""
): FxQuote {
  positive(storedRate, "document rate");
  return {
    store: "document",
    currency: normalizeFxCurrency(currency),
    quotedCurrency: String(currency).trim().toUpperCase(),
    direction,
    storedRate: String(storedRate),
    effectiveDate,
    source: "document",
    rateId: null,
    createdAt: null,
  };
}

/** Currency units per 1 USD, the canonical statement of a rate (display scale). */
export function unitsPerUsd(quote: FxQuote, decimals = 10): string {
  const stored = positive(quote.storedRate, "unitsPerUsd");
  const value = quote.direction === "UNITS_PER_USD" ? stored : new Decimal(1).div(stored);
  return value.toDecimalPlaces(decimals).toFixed(decimals);
}

/** USD per 1 currency unit (display scale). */
export function usdPerUnit(quote: FxQuote, decimals = 10): string {
  const stored = positive(quote.storedRate, "usdPerUnit");
  const value = quote.direction === "USD_PER_UNIT" ? stored : new Decimal(1).div(stored);
  return value.toDecimalPlaces(decimals).toFixed(decimals);
}

/** A native amount in USD, computed in the stored direction (no rounded reciprocal). */
export function convertToUsd(amount: string | number, quote: FxQuote, decimals = 6): string {
  const native = finite(amount, "convertToUsd");
  const stored = positive(quote.storedRate, "convertToUsd");
  const usd = quote.direction === "UNITS_PER_USD" ? native.div(stored) : native.times(stored);
  return usd.toDecimalPlaces(decimals, Decimal.ROUND_HALF_UP).toFixed(decimals);
}

/** A USD amount in the quote's currency, computed in the stored direction. */
export function convertFromUsd(usdAmount: string | number, quote: FxQuote, decimals = 6): string {
  const usd = finite(usdAmount, "convertFromUsd");
  const stored = positive(quote.storedRate, "convertFromUsd");
  const native = quote.direction === "UNITS_PER_USD" ? usd.times(stored) : usd.div(stored);
  return native.toDecimalPlaces(decimals, Decimal.ROUND_HALF_UP).toFixed(decimals);
}
