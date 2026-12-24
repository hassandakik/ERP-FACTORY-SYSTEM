export { formatKg, formatQuantity } from "@/lib/format/numbers";

import { getCurrencyDisplayMetadata, type SupportedAccountingCurrency } from "@shared/currencyCatalog";
import { formatCount as formatCountInLanguage, formatNumber as formatNumberInLanguage } from "@/lib/format/numbers";

export type CurrencyCode = SupportedAccountingCurrency;

/**
 * Returns tailwind text-color classes for a Dr/Cr balance side.
 * Dr (Debit)  = green
 * Cr (Credit) = red
 */
export function drCrClass(side: string | null | undefined): string {
  if (!side) return "";
  return side.toUpperCase() === "CR" ? "text-destructive-soft-foreground" : "text-success-soft-foreground";
}

/**
 * Balance amounts in the monthly GL report use a credit-positive signed value.
 * A negative number is Dr (green), a positive number is Cr (red); zero is neutral.
 * Use drCrClass directly for reports using debit-positive signs.
 */
export function creditPositiveBalanceClass(balance: number): string {
  if (!Number.isFinite(balance) || balance === 0) return "text-muted-foreground";
  return drCrClass(balance > 0 ? "Cr" : "Dr");
}

/**
 * Format a number to remove unnecessary .00 decimals and add comma separators
 * @param num - The number to format
 * @param maxDecimals - Maximum decimal places to show (default 2)
 * @param minDecimals - Minimum decimal places to show (default 0)
 * @returns Formatted string with commas and smart decimals
 */
export function formatNumber(
  num: number | Intl.StringNumericLiteral | null | undefined,
  maxDecimals = 2,
  minDecimals = 0
): string {
  if (num == null || !Number.isFinite(Number(num))) return "0";
  return formatNumberInLanguage(num, { minimumFractionDigits: minDecimals, maximumFractionDigits: maxDecimals });
}

/**
 * Format a currency value (removes .00 for whole numbers, adds commas)
 * @param num - The number to format
 * @returns Formatted string ready for currency display (add $ prefix separately)
 */
export function formatCurrency(num: number | null | undefined): string {
  return formatNumber(num, 2);
}

/**
 * Format a currency value with currency label
 * @param num - The number to format
 * @param currency - The original amount's currency code (e.g. USD, CFA, ZMW)
 * @returns Formatted string with currency symbol/label
 */
export function formatCurrencyWithLabel(num: number | string, currency: CurrencyCode = "USD"): string {
  const numValue = typeof num === "string" ? parseFloat(num) : num;
  if (isNaN(numValue)) return "";

  if (currency === "USD") {
    const isWhole = Math.abs(numValue) % 1 === 0;
    return `$ ${formatNumber(numValue, 2, isWhole ? 0 : 2)}`;
  }
  if (currency === "CFA" || currency === "XOF" || currency === "XAF") {
    return `CFA ${formatNumber(numValue, 0)}`;
  }

  const meta = getCurrencyDisplayMetadata(currency);
  const minDecimals = currency === "ZMW" ? 2 : Math.abs(numValue) % 1 === 0 ? 0 : meta.fractionDigits;
  const formatted = formatNumber(numValue, meta.fractionDigits, minDecimals);
  return `${meta.prefix}${formatted}`;
}

/**
 * Format a percentage value (removes .00 for whole numbers)
 * @param num - The number to format
 * @returns Formatted string with % suffix
 */
export function formatPercent(num: number): string {
  return `${formatNumber(num, 2)}%`;
}

/** A whole count (bales, pieces) rounded to an integer: `formatCount(1234.6)` → "1,235". */
export function formatCount(value: number | string | null | undefined): string {
  return formatCountInLanguage(value);
}
