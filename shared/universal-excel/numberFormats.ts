/**
 * Reusable Excel number-format masks for ERP, Factory, and Properties exports.
 *
 * Display only: these masks never round, convert currencies, or change the
 * numeric values stored in a worksheet. Exporters must still write numbers,
 * not preformatted strings, and supply the actual currency for money fields.
 */
import { getCurrencyDisplayMetadata } from "../currencyCatalog";

export type ExcelNumberFormatKind =
  | "count"
  | "decimal"
  | "weight"
  | "money"
  | "unit-price"
  | "exchange-rate"
  | "percentage";

export interface ExcelNumberFormatOptions {
  /** Required for money and unit-price; never assume an amount is USD. */
  currencyCode?: string;
  /** Digits guaranteed after the decimal separator. */
  minimumFractionDigits?: number;
  /** Additional optional decimal digits (never changes stored precision). */
  maximumFractionDigits?: number;
  negativeStyle?: "minus" | "parentheses";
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

/** Return a native Excel number format; never interpolate an untrusted code. */
export function excelNumberFormat(
  kind: ExcelNumberFormatKind,
  options: ExcelNumberFormatOptions = {}
): string {
  const defaultPrecision = DEFAULT_PRECISION[kind];
  if (!defaultPrecision) throw new Error("Unsupported Excel number-format kind");

  const currencyField = kind === "money" || kind === "unit-price";
  if (!currencyField && options.currencyCode !== undefined) {
    throw new Error("Excel currency code is only valid for money or unit-price");
  }

  let prefix = "";
  let currencyDigits: number | undefined;
  if (currencyField) {
    if (typeof options.currencyCode !== "string") {
      throw new Error("Excel money format requires a currency code");
    }
    const currency = options.currencyCode.trim().toUpperCase();
    // ISO-like codes plus the ERP's legacy CFA alias. Never embed punctuation,
    // quote characters, or Excel number-format instructions from input.
    if (!/^[A-Z][A-Z0-9]{1,9}$/.test(currency)) {
      throw new Error("Invalid Excel currency code");
    }
    const display = getCurrencyDisplayMetadata(currency);
    currencyDigits = display.fractionDigits;
    prefix = '"' + display.prefix + '"';
  }

  const minimum =
    options.minimumFractionDigits ?? (kind === "money" ? currencyDigits! : defaultPrecision.minimum);
  const maximum =
    options.maximumFractionDigits ??
    (kind === "money" && options.minimumFractionDigits === undefined
      ? currencyDigits!
      : Math.max(minimum, defaultPrecision.maximum));

  if (
    !Number.isInteger(minimum) ||
    !Number.isInteger(maximum) ||
    minimum < 0 ||
    maximum < minimum ||
    maximum > MAX_FRACTION_DIGITS ||
    (maximum > 0 && minimum === 0) ||
    (kind === "count" && (minimum !== 0 || maximum !== 0))
  ) {
    throw new Error("Invalid Excel numeric precision");
  }

  const fraction = maximum ? "." + "0".repeat(minimum) + "#".repeat(maximum - minimum) : "";
  const numeric = (kind === "exchange-rate" || kind === "percentage" ? "0" : "#,##0") + fraction;
  const suffix = kind === "percentage" ? "%" : "";
  const positive = prefix + numeric + suffix;

  // Explicit sections make negative and zero displays deterministic while
  // preserving a numeric cell and avoiding naked trailing decimal points.
  const negativeStyle = options.negativeStyle ?? "minus";
  if (negativeStyle !== "minus" && negativeStyle !== "parentheses") {
    throw new Error("Invalid Excel negative-number style");
  }
  const negative = negativeStyle === "parentheses" ? "(" + positive + ")" : "-" + positive;
  const zero = prefix + "0" + fraction + suffix;
  return positive + ";" + negative + ";" + zero;
}
