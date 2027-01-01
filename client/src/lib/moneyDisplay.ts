/**
 * Explicit-currency display for already denominated amounts.
 *
 * No FX conversions happen here. Historical accounting amounts must never be
 * retranslated using a current exchange rate. Use CurrencyContext for any
 * conversion, and only when the business operation explicitly calls for it.
 */
import { getCurrencyDisplayMetadata, normalizeAccountingCurrencyAlias } from "@shared/currencyCatalog";
import { formatFixed, formatNumber, formatTrimmed, numberFormatter } from "@/lib/format/numbers";

export interface MoneyDisplayOptions {
  currency: string;
  locale?: string;
  minimumFractionDigits?: number;
  maximumFractionDigits?: number;
  placeholder?: string;
  /** Show the supplied currency code after the amount. */
  showCurrencyCode?: boolean;
}

export function formatMoneyDisplay(
  amount: number | string | null | undefined,
  {
    currency,
    locale = "en-US",
    minimumFractionDigits,
    maximumFractionDigits,
    placeholder = "—",
    showCurrencyCode = false,
  }: MoneyDisplayOptions
): string {
  if (amount == null || amount === "") return placeholder;
  const text = typeof amount === "string" ? amount.trim() : undefined;
  const numeric = typeof amount === "number" ? amount : Number(text);
  if (!Number.isFinite(numeric)) return placeholder;
  const code = currency.trim().toUpperCase();
  const metadata = getCurrencyDisplayMetadata(code);
  const precision = maximumFractionDigits ?? metadata.fractionDigits;
  const decimals = Math.max(0, Math.min(20, precision));
  // Existing currencies retain their flexible minimum; Kwacha amounts display
  // ngwee explicitly by default (K250.00 rather than K250).
  const defaultMinimum = code === "ZMW" ? 2 : 0;
  const minimum = Math.max(0, Math.min(decimals, minimumFractionDigits ?? defaultMinimum));
  // A fixed-scale API value can be wider than a JavaScript number. Pass that
  // text to Intl directly and retain the existing rounding for extra decimals.
  const exact = text === undefined ? null : /^-?\d+(?:\.(\d+))?$/.exec(text);
  const displayValue = exact && (exact[1]?.length ?? 0) <= decimals ? (exact[0] as Intl.StringNumericLiteral) : numeric;
  const formatted = numberFormatter(locale, {
    minimumFractionDigits: minimum,
    maximumFractionDigits: decimals,
  }).format(displayValue);
  return showCurrencyCode ? `${formatted} ${currency}` : `${metadata.prefix}${formatted}`;
}

/** Numeric-only formatting, e.g. a summary containing several currencies. */
export function formatMoneyNumber(amount: number | string | null | undefined, decimals = 2, locale = "en-US"): string {
  if (amount == null || amount === "") return "—";
  const numeric = typeof amount === "string" ? Number(amount.trim()) : amount;
  return Number.isFinite(numeric)
    ? numeric.toLocaleString(locale, { maximumFractionDigits: Math.max(0, Math.min(decimals, 20)) })
    : "—";
}

/** USD amounts with fixed decimals: the one-line form of formatMoneyDisplay for hard-USD screens. */
export function formatUsd(
  amount: number | string | null | undefined,
  minimumFractionDigits = 2,
  maximumFractionDigits = minimumFractionDigits
): string {
  return formatMoneyDisplay(amount, { currency: "USD", minimumFractionDigits, maximumFractionDigits });
}

/** formatUsd for totals and form fields, where a blank or invalid amount reads "$0.00" instead of "—". */
export function formatUsdOrZero(amount: number | string | null | undefined, fractionDigits = 2): string {
  return formatMoneyDisplay(amount, {
    currency: "USD",
    minimumFractionDigits: fractionDigits,
    maximumFractionDigits: fractionDigits,
    placeholder: formatUsd(0, fractionDigits),
  });
}

/** US dollars that show cents only when there are some: "$5", "$5.50"; blank → "$0". */
export function formatUsdTrimmed(amount: number | string | null | undefined): string {
  return `$${formatTrimmed(amount)}`;
}

/** US dollars on a printed receipt: no minus sign, cents only when there are some, same in every language. */
export function formatUsdReceipt(amount: number): string {
  return formatUsd(Math.abs(amount)).replace(/\.00$/, "");
}

/** US dollars with their sign, every other currency with its code: "$1,250.00", "EUR 1,250.00"; blank → zero. */
export function formatMoneyWithCode(amount: number | string | null | undefined, currency: string): string {
  return currency === "USD" ? formatUsdOrZero(amount) : `${currency} ${formatFixed(Number(amount))}`;
}

// Keep original USD text spacing and zero-decimal CFA presentation. ZMW
// always uses two decimal places (ngwee): K250.00. `usdDecimals` lets a USD rate
// keep more than two decimals.
export function formatNativeMoney(
  amount: number | string | null | undefined,
  currency: string,
  usdDecimals = 2
): string {
  if (amount === null || amount === undefined || amount === "") return "";
  const number = typeof amount === "number" ? amount : Number(amount);
  if (!Number.isFinite(number)) return "";
  const code = normalizeAccountingCurrencyAlias(currency);
  if (code === "USD") {
    const whole = Math.abs(number) % 1 === 0;
    return "$ " + formatNumber(number, { minimumFractionDigits: whole ? 0 : 2, maximumFractionDigits: usdDecimals });
  }
  if (code === "CFA") return "CFA " + formatNumber(Math.round(number), { maximumFractionDigits: 0 });
  return formatMoneyDisplay(code === "ZMW" ? amount : number, { currency: code });
}
