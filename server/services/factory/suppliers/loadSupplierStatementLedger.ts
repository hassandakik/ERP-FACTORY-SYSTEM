import { MoneyDecimal, toMoney } from "../../../lib/money";
import type Decimal from "decimal.js";

// Amounts are summed as exact decimals (server/lib/money.ts) and only turned
// into fixed-point strings when the response is built.
export const ZERO = new MoneyDecimal(0);

export const decimalMax = (a: Decimal, b: Decimal) => (a.gt(b) ? a : b);

/** "+$1,234.57" / "-EUR 10.00": rounded to cents exactly, then grouped for display. */
export const formatLedgerAmount = (amount: string | null, cc: string, negative: boolean) => {
  const prefix = cc !== "USD" ? `${cc} ` : "$";
  const cents = Number(toMoney(amount).toFixed(2));
  return `${negative ? "-" : "+"}${prefix}${cents.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
};
