// Extracted from ./currencyAmountsCore.ts
import Decimal from "decimal.js";
import { HttpError } from "../../lib/httpError";
import { isSupportedAccountingCurrency, normalizeAccountingCurrencyAlias } from "@shared/currencyCatalog";

export const RateConvention = {
  /** Transaction currency IS base currency (e.g. USD voucher in a USD-base company). */
  IDENTITY: "IDENTITY",
  /**
   * exchangeRate = number of transaction-currency units per 1 base unit.
   * e.g. CFA per USD:  baseUsd = cfaAmount / exchangeRate
   */
  TRANSACTION_PER_BASE: "TRANSACTION_PER_BASE",
  /**
   * exchangeRate = number of base-currency units per 1 transaction unit.
   * (Reserved; not used for current ERP flows.)
   */
  BASE_PER_TRANSACTION: "BASE_PER_TRANSACTION",
} as const;

export type RateConventionValue = (typeof RateConvention)[keyof typeof RateConvention];

/**
 * Normalise a currency code: upper-cases it and keeps "CFA" as the project identifier.
 *
 * This project uses "CFA" (not ISO-4217 "XOF") everywhere: in the database,
 * in APIs, in screen labels, and in exchange-rate records.  Incoming "XOF"
 * (from external feeds or user input) is normalised to "CFA" at this boundary.
 * The other direction ("CFA" → "XOF") is deliberately NOT performed.
 *
 * Throws for unsupported or empty codes.
 */
export function normalizeCurrencyCode(code: string | null | undefined): string {
  if (!code || typeof code !== "string") {
    throw new Error("Currency code must be a non-empty string.");
  }
  const upper = normalizeAccountingCurrencyAlias(code);
  // XOF retains the legacy project identifier CFA; ZMW remains ZMW.
  if (!isSupportedAccountingCurrency(upper)) {
    throw new Error(`Unsupported currency code: "${upper}". Add it to currencyAmounts.ts if needed.`);
  }
  return upper;
}

/**
 * A missing or invalid exchange rate on the request. Routes answer it with 400
 * so the user sees the message and can enter a rate, instead of a server error.
 */
export class InvalidExchangeRateError extends HttpError {
  constructor(message: string) {
    super(400, message);
    this.name = "InvalidExchangeRateError";
  }
}

/**
 * Validate a historical exchange rate.
 * Returns the rate as a Decimal. Throws for zero, negative, NaN, Infinity,
 * or non-numeric strings. Never silently defaults to 1.
 */
export function validateHistoricalRate(rate: string | number | null | undefined, context = "exchange rate"): Decimal {
  if (rate === null || rate === undefined || rate === "") {
    throw new InvalidExchangeRateError(`${context}: a valid positive rate is required; got null/undefined/empty.`);
  }
  let d: Decimal;
  try {
    d = new Decimal(rate);
  } catch {
    throw new InvalidExchangeRateError(`${context}: "${rate}" is not a valid numeric rate.`);
  }
  if (!d.isFinite()) {
    throw new InvalidExchangeRateError(`${context}: rate must be finite; got "${rate}".`);
  }
  if (d.lte(0)) {
    throw new InvalidExchangeRateError(`${context}: rate must be positive; got "${rate}".`);
  }
  return d;
}

/**
 * Convert a transaction-currency amount to base currency (USD).
 *
 * For TRANSACTION_PER_BASE (CFA per USD):
 *   baseAmount = transactionAmount / rate
 *
 * For IDENTITY (USD in a USD-base company):
 *   baseAmount = transactionAmount
 *
 * Never silently falls back to 1 for a non-base currency without a rate.
 */
export function convertTransactionToBase(
  transactionAmount: string | number,
  transactionCurrency: string,
  baseCurrency: string,
  historicalRate: string | number | null | undefined,
  convention: RateConventionValue
): string {
  const txNorm = normalizeCurrencyCode(transactionCurrency);
  const baseNorm = normalizeCurrencyCode(baseCurrency);
  const amount = new Decimal(transactionAmount);
  if (!amount.isFinite()) throw new Error("transactionAmount must be finite");

  if (txNorm === baseNorm) {
    return amount.toDecimalPlaces(6).toFixed(6);
  }
  if (convention === RateConvention.IDENTITY) {
    throw new InvalidExchangeRateError(
      `IDENTITY is invalid for ${txNorm}->${baseNorm}; an explicit foreign-currency rate is required.`
    );
  }

  if (convention === RateConvention.TRANSACTION_PER_BASE) {
    // baseAmount = transactionAmount / rate  (e.g. CFA / cfaPerUsd = USD)
    const rate = validateHistoricalRate(historicalRate, `convertTransactionToBase rate for ${txNorm}→${baseNorm}`);
    return amount.div(rate).toDecimalPlaces(6).toFixed(6);
  }

  if (convention === RateConvention.BASE_PER_TRANSACTION) {
    // baseAmount = transactionAmount * rate  (e.g. EUR * usdPerEur = USD)
    const rate = validateHistoricalRate(historicalRate, `convertTransactionToBase rate for ${txNorm}→${baseNorm}`);
    return amount.times(rate).toDecimalPlaces(6).toFixed(6);
  }

  throw new Error(`Unknown rate convention: "${convention}"`);
}
