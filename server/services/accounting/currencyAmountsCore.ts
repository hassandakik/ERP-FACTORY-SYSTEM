// Extracted from ./currencyAmounts.ts to keep that module under the source-size cap.
/**
 * server/services/accounting/currencyAmounts.ts
 *
 * Phase 2 — Shared Currency Domain Service
 *
 * General ERP accounting currency helpers.
 *
 * RATE CONVENTION — general ERP vouchers (distinct from factory costing):
 *
 *   For a USD-base company with CFA transaction currency:
 *     exchangeRate = CFA per 1 USD   (TRANSACTION_PER_BASE)
 *     baseUsd      = cfaAmount / exchangeRate
 *     cfaAmount    = baseUsd  * exchangeRate
 *
 * The factory raw-material module uses the OPPOSITE convention
 * (fxRateToUsd = USD per foreign unit, multiplication converts to USD).
 * NEVER pass a TRANSACTION_PER_BASE rate into factory costing helpers,
 * and NEVER pass a factory fxRateToUsd rate into these helpers.
 */

import Decimal from "decimal.js";
import {
  RateConvention,
  normalizeCurrencyCode,
  InvalidExchangeRateError,
  validateHistoricalRate,
  type RateConventionValue,
} from "./currencyAmountsCoreHelpers";
export {
  RateConvention,
  normalizeCurrencyCode,
  InvalidExchangeRateError,
  validateHistoricalRate,
  convertTransactionToBase,
  type RateConventionValue,
} from "./currencyAmountsCoreHelpers";

// ─── Rate-convention enum ────────────────────────────────────────────────────

// ─── Branded normalized-entry type ──────────────────────────────────────────

/**
 * Opaque brand so callers cannot confuse a raw (un-normalized) entry object
 * with one that has passed through normalizeVoucherEntryAmounts().
 *
 * Use this type as the accepted parameter wherever only normalized entries
 * should be accepted.
 */
// Runtime Symbol — must be a real value (not `declare const`) so it exists
// both in TypeScript and at JS execution time (tests, compiled output).
export const _normalizedBrand = Symbol("normalizedEntryAmounts");

export interface NormalizedEntryAmounts {
  readonly [_normalizedBrand]: true;
  /** Currency code of the original transaction (e.g. "CFA", "USD"). Uses the project alias "CFA", not ISO "XOF". */
  readonly transactionCurrency: string;
  /** Original transaction-currency debit (≥0). String for decimal precision. */
  readonly transactionDebitAmount: string;
  /** Original transaction-currency credit (≥0). */
  readonly transactionCreditAmount: string;
  /** Historical base-currency (USD) debit amount. */
  readonly baseDebitAmount: string;
  /** Historical base-currency (USD) credit amount. */
  readonly baseCreditAmount: string;
  /** The historical exchange rate stored at posting time. */
  readonly historicalExchangeRate: string;
  /** The rate convention used (IDENTITY | TRANSACTION_PER_BASE | BASE_PER_TRANSACTION). */
  readonly rateConvention: RateConventionValue;
  /**
   * Backward-compatible debitAmount (= baseDebitAmount).
   * Always stores the historical base (USD) value so legacy queries remain correct.
   */
  readonly debitAmount: string;
  /**
   * Backward-compatible creditAmount (= baseCreditAmount).
   */
  readonly creditAmount: string;
}

// ─── Supported currencies ────────────────────────────────────────────────────

// Currency availability and labels are shared with the client via @shared/currencyCatalog.

// ─── Public helpers ──────────────────────────────────────────────────────────

/**
 * Convert between ERP foreign units per USD and Factory USD per foreign unit.
 * Rates must come from the correct company and transaction date; no rate is
 * looked up, assumed, or substituted here.
 */
function invertPositiveRate(rate: string | number | null | undefined, context: string): string {
  const original = validateHistoricalRate(rate, context);
  const inverted = new Decimal(1).div(original).toDecimalPlaces(10);
  if (!inverted.isFinite() || inverted.lte(0)) {
    throw new InvalidExchangeRateError(`${context}: reciprocal is too small to store at 10 decimals.`);
  }
  return inverted.toFixed(10);
}

/** ERP: foreign units per 1 USD -> Factory: USD per foreign unit. */
export function erpTransactionPerUsdToFactoryUsdPerUnit(rate: string | number | null | undefined): string {
  return invertPositiveRate(rate, "ERP transaction-per-USD rate");
}

/** Factory: USD per foreign unit -> ERP: foreign units per 1 USD. */
export function factoryUsdPerUnitToErpTransactionPerUsd(rate: string | number | null | undefined): string {
  return invertPositiveRate(rate, "Factory USD-per-unit rate");
}

/**
 * Convert a base-currency (USD) amount to transaction currency.
 *
 * For TRANSACTION_PER_BASE (CFA per USD):
 *   transactionAmount = baseAmount * rate
 */
export function convertBaseToTransaction(
  baseAmount: string | number,
  transactionCurrency: string,
  baseCurrency: string,
  historicalRate: string | number | null | undefined,
  convention: RateConventionValue
): string {
  const txNorm = normalizeCurrencyCode(transactionCurrency);
  const baseNorm = normalizeCurrencyCode(baseCurrency);
  const amount = new Decimal(baseAmount);
  if (!amount.isFinite()) throw new Error("baseAmount must be finite");

  if (txNorm === baseNorm) {
    return amount.toDecimalPlaces(6).toFixed(6);
  }
  if (convention === RateConvention.IDENTITY) {
    throw new InvalidExchangeRateError(
      `IDENTITY is invalid for ${baseNorm}->${txNorm}; an explicit foreign-currency rate is required.`
    );
  }

  if (convention === RateConvention.TRANSACTION_PER_BASE) {
    const rate = validateHistoricalRate(historicalRate, `convertBaseToTransaction rate for ${baseNorm}→${txNorm}`);
    return amount.times(rate).toDecimalPlaces(6).toFixed(6);
  }

  if (convention === RateConvention.BASE_PER_TRANSACTION) {
    const rate = validateHistoricalRate(historicalRate, `convertBaseToTransaction rate for ${baseNorm}→${txNorm}`);
    return amount.div(rate).toDecimalPlaces(6).toFixed(6);
  }

  throw new Error(`Unknown rate convention: "${convention}"`);
}

export interface NormalizeVoucherEntryAmountsInput {
  /** Transaction currency code, e.g. "ZMW", "USD" or legacy "CFA". ISO "XOF" is normalised to "CFA". */
  transactionCurrency: string;
  /** Base/functional currency of the company (typically "USD"). */
  baseCurrency: string;
  /**
   * Transaction-currency debit amount as typed/submitted.
   * Pass "0" (not null) when this entry has no debit side.
   */
  transactionDebitAmount: string | number;
  /**
   * Transaction-currency credit amount as typed/submitted.
   * Pass "0" (not null) when this entry has no credit side.
   */
  transactionCreditAmount: string | number;
  /**
   * The historical exchange rate at posting time.
   * For TRANSACTION_PER_BASE: foreign units per USD, locked on the voucher.
   * Required for any non-IDENTITY entry; must be a valid positive number.
   * NEVER pass null for a non-base currency — the function will throw.
   */
  historicalRate: string | number | null | undefined;
}

/**
 * Core normalization function.
 *
 * Validates inputs and returns a branded NormalizedEntryAmounts object
 * that carries all dual-currency fields ready to be persisted.
 *
 * Rules:
 *  - An entry must have exactly one of debit or credit > 0 (not both, not neither).
 *  - For USD in a USD-base company: convention = IDENTITY, rate = 1.
 *  - For CFA or ZMW using foreign units per USD: convention = TRANSACTION_PER_BASE,
 *    baseDebit = txDebit / rate, backward-compat debitAmount = baseDebit.
 *  - debitAmount (backward compat) always equals baseDebitAmount.
 */
export function normalizeVoucherEntryAmounts(input: NormalizeVoucherEntryAmountsInput): NormalizedEntryAmounts {
  const { baseCurrency, historicalRate } = input;

  const txCurrency = normalizeCurrencyCode(input.transactionCurrency);
  const baseCcy = normalizeCurrencyCode(baseCurrency);

  const txDebit = new Decimal(input.transactionDebitAmount ?? 0);
  const txCredit = new Decimal(input.transactionCreditAmount ?? 0);

  if (!txDebit.isFinite() || !txCredit.isFinite()) {
    throw new Error("Posted transaction debit and credit amounts must be finite");
  }

  // Validate: amounts must be non-negative
  if (txDebit.lt(0)) throw new Error("transactionDebitAmount must be ≥ 0");
  if (txCredit.lt(0)) throw new Error("transactionCreditAmount must be ≥ 0");

  // Validate: exactly one side must carry value (for posted entries)
  const debitPositive = txDebit.gt(0);
  const creditPositive = txCredit.gt(0);
  if (debitPositive && creditPositive) {
    throw new Error(
      `A voucher entry cannot have both debit (${txDebit.toFixed()}) and credit (${txCredit.toFixed()}) > 0.`
    );
  }
  if (!debitPositive && !creditPositive) {
    throw new Error("A posted voucher entry must have either debit or credit > 0.");
  }

  // Determine convention
  let convention: RateConventionValue;
  let rateDecimal: Decimal;
  let rateStr: string;

  if (txCurrency === baseCcy) {
    convention = RateConvention.IDENTITY;
    rateDecimal = new Decimal(1);
    rateStr = "1.0000000000";
  } else {
    // Non-base currency REQUIRES a valid positive rate — never silently default to 1
    rateDecimal = validateHistoricalRate(historicalRate, `historical rate for ${txCurrency}/${baseCcy}`);
    rateStr = rateDecimal.toDecimalPlaces(10).toFixed(10);
    // Compute using exactly the rate precision that is persisted on the entry.
    rateDecimal = validateHistoricalRate(rateStr, `stored historical rate for ${txCurrency}/${baseCcy}`);
    // ERP foreign vouchers store transaction units per one base unit.
    convention = RateConvention.TRANSACTION_PER_BASE;
  }

  // Compute base amounts
  let baseDebit: Decimal;
  let baseCredit: Decimal;

  if (convention === RateConvention.IDENTITY) {
    baseDebit = txDebit;
    baseCredit = txCredit;
  } else if (convention === RateConvention.TRANSACTION_PER_BASE) {
    baseDebit = txDebit.div(rateDecimal);
    baseCredit = txCredit.div(rateDecimal);
  } else {
    baseDebit = txDebit.times(rateDecimal);
    baseCredit = txCredit.times(rateDecimal);
  }

  const baseDebitStr = baseDebit.toDecimalPlaces(6).toFixed(6);
  const baseCreditStr = baseCredit.toDecimalPlaces(6).toFixed(6);

  return {
    [_normalizedBrand]: true,
    transactionCurrency: txCurrency,
    transactionDebitAmount: txDebit.toDecimalPlaces(6).toFixed(6),
    transactionCreditAmount: txCredit.toDecimalPlaces(6).toFixed(6),
    baseDebitAmount: baseDebitStr,
    baseCreditAmount: baseCreditStr,
    historicalExchangeRate: rateStr,
    rateConvention: convention,
    // Backward-compatible fields always equal the historical base amounts.
    // Legacy queries that SUM debitAmount - creditAmount over entries get the
    // historical USD value, not a mix of transaction-currency and base-currency rows.
    debitAmount: baseDebitStr,
    creditAmount: baseCreditStr,
  } as NormalizedEntryAmounts;
}
