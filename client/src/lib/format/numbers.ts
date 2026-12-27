import { numberLocale, resolveFormatSettings, type FormatSettingsOverride } from "./formatSettings";

type NumericInput = number | string | null | undefined;

export interface NumberFormatOptions extends FormatSettingsOverride {
  minimumFractionDigits?: number;
  maximumFractionDigits?: number;
  /** Text for a blank or non-numeric value (default "0"). */
  placeholder?: string;
  /** Text for exactly zero, such as "" or "—" (default: the formatted zero). */
  zero?: string;
  signDisplay?: Intl.NumberFormatOptions["signDisplay"];
  useGrouping?: boolean;
}

const formatterCache = new Map<string, Intl.NumberFormat>();

/** One Intl.NumberFormat per locale and options; constructing one costs about 50× a format call. */
export function numberFormatter(locale: string, options: Intl.NumberFormatOptions): Intl.NumberFormat {
  const key = `${locale}|${JSON.stringify(options)}`;
  let formatter = formatterCache.get(key);
  if (!formatter) {
    formatter = new Intl.NumberFormat(locale, options);
    formatterCache.set(key, formatter);
  }
  return formatter;
}

function clampDigits(value: number | undefined, fallback: number): number {
  return Math.max(0, Math.min(20, value ?? fallback));
}

/** A plain decimal string goes to Intl as text, so wide fixed-scale API values round exactly. */
function numericValue(value: NumericInput): number | Intl.StringNumericLiteral | null {
  if (value == null || value === "") return null;
  if (typeof value === "number") return Number.isFinite(value) ? value : null;
  const text = value.trim();
  if (/^-?\d+(?:\.\d+)?$/.test(text)) return text as Intl.StringNumericLiteral;
  const parsed = Number(text);
  return text !== "" && Number.isFinite(parsed) ? parsed : null;
}

/**
 * A number with thousands separators in the user's language: up to 2 decimals
 * by default, none forced. `formatNumber(1234.5)` → "1,234.5" (en), "1 234,5" (fr).
 */
export function formatNumber(value: NumericInput, options: NumberFormatOptions = {}): string {
  const maximumFractionDigits = clampDigits(options.maximumFractionDigits, 2);
  const minimumFractionDigits = Math.min(clampDigits(options.minimumFractionDigits, 0), maximumFractionDigits);
  const numeric = numericValue(value);
  if (numeric === null) return options.placeholder ?? "0";
  if (options.zero !== undefined && Number(numeric) === 0) return options.zero;
  const { language } = resolveFormatSettings(options);
  const intlOptions: Intl.NumberFormatOptions = { minimumFractionDigits, maximumFractionDigits };
  if (options.signDisplay) intlOptions.signDisplay = options.signDisplay;
  if (options.useGrouping === false) intlOptions.useGrouping = false;
  return numberFormatter(numberLocale(language), intlOptions).format(numeric);
}

/**
 * A whole count rounded to an integer: `formatCount(1234.6)` → "1,235". A blank value counts as zero
 * unless there is a `placeholder` for it.
 */
export function formatCount(
  value: NumericInput,
  options: FormatSettingsOverride & Pick<NumberFormatOptions, "placeholder" | "zero"> = {}
): string {
  const numeric = numericValue(value);
  if (numeric === null && options.placeholder !== undefined) return options.placeholder;
  const count = Number(numeric ?? 0);
  if (count === 0 && options.zero !== undefined) return options.zero;
  return formatNumber(Math.round(count), { ...options, zero: undefined, maximumFractionDigits: 0 });
}

/** An amount that shows cents only when it has some: `formatTrimmed(5)` → "5", `formatTrimmed(5.5)` → "5.50". */
export function formatTrimmed(value: NumericInput): string {
  const cents = Math.round(Number(numericValue(value) ?? 0) * 100);
  return formatFixed(cents / 100, cents % 100 === 0 ? 0 : 2);
}

/**
 * A percentage of a value already in percent units: `formatPercent(12.5)` → "12.5%".
 * French puts a narrow space before the sign ("12,5 %").
 */
export function formatPercent(value: NumericInput, options: NumberFormatOptions = {}): string {
  const formatted = formatNumber(value, { maximumFractionDigits: 2, ...options });
  if (options.placeholder !== undefined && formatted === options.placeholder) return formatted;
  const { language } = resolveFormatSettings(options);
  return language === "fr" ? `${formatted}\u202f%` : `${formatted}%`;
}

/** A number that always shows the same decimals: `formatFixed(1234.5)` → "1,234.50"; blank → "0.00". */
export function formatFixed(value: NumericInput, decimals = 2): string {
  const digits = { minimumFractionDigits: decimals, maximumFractionDigits: decimals };
  return formatNumber(numericValue(value) ?? 0, digits);
}

/**
 * Quantity or weight with thousands separators and up to `maxDecimals` decimals.
 * Pass `minDecimals` when a report needs to keep its fixed scale. Plain decimal
 * strings already at the requested scale keep their exact digits.
 */
export function formatQuantity(value: number | string | null | undefined, maxDecimals = 3, minDecimals = 0): string {
  const digits = { minimumFractionDigits: minDecimals, maximumFractionDigits: maxDecimals };
  if (typeof value !== "string") return formatNumber(value, digits);
  const text = value.trim();
  const exact = /^-?\d+(?:\.(\d+))?$/.exec(text);
  const numeric =
    exact && (exact[1]?.length ?? 0) <= maxDecimals ? (exact[0] as Intl.StringNumericLiteral) : Number.parseFloat(text);
  return formatNumber(numeric, digits);
}

/** A number, or a dash when it is not known: `formatOrDash(12.5)` → "12.5", blank → "—". */
export function formatOrDash(value: NumericInput, maxDecimals = 3): string {
  return formatNumber(value, { maximumFractionDigits: maxDecimals, placeholder: "—" });
}

/** A stock balance with its unit, blank at zero: `formatStockBalance(1250.5)` → "1,250.50 BL". */
export function formatStockBalance(value: number, unit = "BL"): string {
  return value === 0 ? "" : `${formatFixed(value)} ${unit}`;
}

/** A weight with its unit: `formatKg(12.34, 1)` → "12.3 kg"; blank or zero → "0 kg". */
export function formatKg(value: number | string | null | undefined, maxDecimals = 1, minDecimals = 0): string {
  return `${formatQuantity(value, maxDecimals, minDecimals)} kg`;
}
