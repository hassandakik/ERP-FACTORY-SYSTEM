/**
 * Reusable Excel number-format masks for ERP, Factory, and Properties exports.
 *
 * Display only: these masks never round, convert currencies, or change the
 * numeric values stored in a worksheet. Exporters must still write numbers,
 * not preformatted strings, and supply the actual currency for money fields.
 */
import { getCurrencyDisplayMetadata } from "../currencyCatalog";

export type ExcelNumberFormatKind =
  "count" | "decimal" | "weight" | "money" | "unit-price" | "exchange-rate" | "percentage";

export interface ExcelNumberFormatOptions {
  /** Required for money and unit-price; never assume an amount is USD. */
  currencyCode?: string;
  /** Digits guaranteed after the decimal separator. */
  minimumFractionDigits?: number;
  /** Additional optional decimal digits (never changes stored precision). */
  maximumFractionDigits?: number;
  negativeStyle?: "minus" | "parentheses";
  /** Opt-in sign colors: green positive, red negative, neutral zero. */
  colorBySign?: boolean;
}

interface Precision {
  minimum: number;
  maximum: number;
}

const DEFAULT_PRECISION: Readonly<Record<ExcelNumberFormatKind, Precision>> = {
  count: { minimum: 0, maximum: 0 },
  decimal: { minimum: 1, maximum: 3 },
  weight: { minimum: 1, maximum: 3 },
  money: { minimum: 2, maximum: 2 },
  "unit-price": { minimum: 2, maximum: 4 },
  "exchange-rate": { minimum: 4, maximum: 8 },
  percentage: { minimum: 2, maximum: 2 },
};

const MAX_FRACTION_DIGITS = 10;

function currencyDisplay(kind: ExcelNumberFormatKind, code: string | undefined) {
  const monetary = kind === "money" || kind === "unit-price";
  if (!monetary) {
    if (code !== undefined) throw new Error("Excel currency code is only valid for money or unit-price");
    return { prefix: "", fractionDigits: 2 };
  }
  if (typeof code !== "string") throw new Error("Excel money format requires a currency code");
  const currency = code.trim().toUpperCase();
  if (!/^[A-Z][A-Z0-9]{1,9}$/.test(currency)) throw new Error("Invalid Excel currency code");
  const display = getCurrencyDisplayMetadata(currency);
  return { prefix: '"' + display.prefix + '"', fractionDigits: display.fractionDigits };
}

function validatePrecision(kind: ExcelNumberFormatKind, { minimum, maximum }: Precision): void {
  const validIntegers = [minimum, maximum].every(Number.isInteger);
  const validRange = minimum >= 0 && maximum >= minimum && maximum <= MAX_FRACTION_DIGITS;
  const validDecimal = minimum > 0 || maximum === 0;
  const validCount = kind !== "count" || maximum === 0;
  if (![validIntegers, validRange, validDecimal, validCount].every(Boolean)) {
    throw new Error("Invalid Excel numeric precision");
  }
}

function precisionFor(kind: ExcelNumberFormatKind, options: ExcelNumberFormatOptions, digits: number): Precision {
  const defaults = DEFAULT_PRECISION[kind];
  if (!defaults) throw new Error("Unsupported Excel number-format kind");
  const defaultMinimum = kind === "money" ? digits : defaults.minimum;
  const minimum = options.minimumFractionDigits ?? defaultMinimum;
  const defaultMaximum = kind === "money" && options.minimumFractionDigits === undefined ? digits : defaults.maximum;
  const maximum = options.maximumFractionDigits ?? Math.max(minimum, defaultMaximum);
  const precision = { minimum, maximum };
  validatePrecision(kind, precision);
  return precision;
}

function negativeFormat(positive: string, style: ExcelNumberFormatOptions["negativeStyle"]): string {
  if (style === "parentheses") return "(" + positive + ")";
  if (style === undefined || style === "minus") return "-" + positive;
  throw new Error("Invalid Excel negative-number style");
}

/** Return a native Excel number format; never interpolate an untrusted code. */
export function excelNumberFormat(kind: ExcelNumberFormatKind, options: ExcelNumberFormatOptions = {}): string {
  const { prefix, fractionDigits } = currencyDisplay(kind, options.currencyCode);
  const { minimum, maximum } = precisionFor(kind, options, fractionDigits);
  const fraction = maximum ? "." + "0".repeat(minimum) + "#".repeat(maximum - minimum) : "";
  const numeric = (kind === "exchange-rate" || kind === "percentage" ? "0" : "#,##0") + fraction;
  const suffix = kind === "percentage" ? "%" : "";
  const positive = prefix + numeric + suffix;
  const negative = negativeFormat(positive, options.negativeStyle);
  const zero = prefix + "0" + fraction + suffix;
  return [options.colorBySign ? "[Green]" + positive : positive,
    options.colorBySign ? "[Red]" + negative : negative, zero].join(";");
}
