/** Exact arithmetic with an explicit "not known": null never turns into zero. */
import type Decimal from "decimal.js";
import { MoneyDecimal, type MoneyInput, toMoney } from "../../lib/money";

export type Amount = Decimal | null;
export const ZERO: Decimal = new MoneyDecimal(0);
export const dec = (value: MoneyInput): Decimal => toMoney(value);
export const known = (value: MoneyInput): Amount => (value === null || value === undefined ? null : toMoney(value));

/** a ÷ b, or null when the divisor is zero or either side is unknown. */
export function ratio(a: Amount, b: Amount): Amount {
  return a === null || b === null || b.isZero() ? null : a.div(b);
}

export function percentOf(a: Amount, b: Amount): Amount {
  return ratio(a, b)?.times(100) ?? null;
}

export function minus(a: Amount, b: Amount): Amount {
  return a === null || b === null ? null : a.minus(b);
}

export function times(a: Amount, b: Amount): Amount {
  return a === null || b === null ? null : a.times(b);
}

export function sumKnown(values: Iterable<Amount>): Amount {
  let total: Amount = null;
  for (const value of values) if (value !== null) total = (total ?? ZERO).plus(value);
  return total;
}

/** For the JSON payload; rounding happens only here. */
export function out(value: Amount, places = 2): number | null {
  return value === null ? null : value.toDecimalPlaces(places).toNumber();
}

const GROUPED = [0, 1, 2, 3, 4].map(
  (digits) => new Intl.NumberFormat("en-US", { minimumFractionDigits: digits, maximumFractionDigits: digits })
);
/** A quantity inside a sentence: 12,000,000 instead of 12000000. */
export function spoken(value: Amount | number | undefined, places = 0): string {
  return value === null || value === undefined ? "—" : (GROUPED[places]?.format(Number(value)) ?? String(value));
}
