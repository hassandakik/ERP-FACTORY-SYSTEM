/**
 * Pure string rules behind NumericInput. The field is a text input (so phones
 * show the numeric pad and scrolling never changes the value), which means the
 * browser no longer cleans up what is typed or pasted: these helpers do.
 */

export type NumericInputRules = {
  allowNegative: boolean;
  allowDecimal: boolean;
};

const ARABIC_INDIC_ZERO = 0x0660;
const EASTERN_ARABIC_INDIC_ZERO = 0x06f0;

function toAsciiDigits(raw: string): string {
  return raw.replace(/[\u0660-\u0669\u06f0-\u06f9]/g, (digit) => {
    const code = digit.charCodeAt(0);
    const zero = code >= EASTERN_ARABIC_INDIC_ZERO ? EASTERN_ARABIC_INDIC_ZERO : ARABIC_INDIC_ZERO;
    return String(code - zero);
  });
}

/**
 * Turns whatever was typed or pasted into a string a number parser accepts,
 * keeping the partial states people pass through while typing ("", "-", "1.").
 * A comma is read as the decimal separator (French and Arabic keyboards) unless
 * the text also contains a dot, in which case commas are thousands separators.
 *
 * A whole-number field stops at the decimal separator and keeps it ("4.5" gives
 * "4."), so the digits after it are never read as part of the whole number. Only
 * a complete group of thousands ("1,250") is joined up.
 */
export function sanitizeNumericText(raw: string, rules: NumericInputRules): string {
  let text = toAsciiDigits(raw)
    .replace(/[\s\u00a0\u202f']/g, "")
    .replace(/\u066b/g, ".")
    .replace(/\u066c/g, ",")
    .replace(/\u2212/g, "-");
  if (!rules.allowDecimal && /^-?\d{1,3}(,\d{3})+$/.test(text)) text = text.replace(/,/g, "");
  text = text.includes(".") ? text.replace(/,/g, "") : text.replace(/,/g, ".");

  const negative = rules.allowNegative && text.startsWith("-");
  let body = text.replace(/[^0-9.]/g, "");
  const dot = body.indexOf(".");
  if (dot !== -1) {
    const decimals = rules.allowDecimal ? body.slice(dot + 1).replace(/\./g, "") : "";
    body = `${body.slice(0, dot) || "0"}.${decimals}`;
  }
  return negative ? `-${body}` : body;
}

/** The number a (sanitized) string stands for, or null while it is empty or partial. */
export function parseNumericText(text: string): number | null {
  const trimmed = text.trim();
  if (trimmed === "" || trimmed === "-" || trimmed === "." || trimmed === "-.") return null;
  const value = Number(trimmed);
  return Number.isFinite(value) ? value : null;
}

/** How a controlled value is shown: non-finite numbers (NaN from parseFloat("")) show as empty. */
export function numericValueToText(value: unknown): string {
  if (value === null || value === undefined) return "";
  if (typeof value === "number") return Number.isFinite(value) ? String(value) : "";
  return String(value);
}

/**
 * Whether the text the person is typing still stands for the value the parent
 * holds. While it does, the field keeps showing the typed text ("1.", "0.50",
 * "") instead of the parent's normalised value, which would otherwise swallow
 * the decimal point. An empty or partial draft matches an empty, zero or
 * non-numeric value, because parents commonly store `Number("") || 0`.
 */
export function draftMatchesValue(draft: string, valueText: string): boolean {
  if (draft === valueText) return true;
  const draftNumber = parseNumericText(draft);
  const valueNumber = parseNumericText(valueText);
  if (draftNumber === null) return valueNumber === null || valueNumber === 0;
  return draftNumber === valueNumber;
}

export function inferAllowDecimal(step: unknown): boolean {
  if (step === undefined || step === null || step === "" || step === "any") return true;
  const value = Number(step);
  return !Number.isFinite(value) || !Number.isInteger(value);
}

export function inferAllowNegative(min: unknown): boolean {
  if (min === undefined || min === null || min === "") return true;
  const value = Number(min);
  return !Number.isFinite(value) || value < 0;
}

export function numericPattern(rules: NumericInputRules): string {
  return `${rules.allowNegative ? "-?" : ""}[0-9]*${rules.allowDecimal ? "(?:\\.[0-9]*)?" : "\\.?"}`;
}

/** Native min/max checking, which a text input no longer does on its own. Empty when valid. */
export function rangeMessage(text: string, min: unknown, max: unknown): string {
  const value = parseNumericText(text);
  if (value === null) return "";
  const lower = min === undefined || min === null || min === "" ? NaN : Number(min);
  const upper = max === undefined || max === null || max === "" ? NaN : Number(max);
  if (Number.isFinite(lower) && value < lower) return `\u2265 ${lower}`;
  if (Number.isFinite(upper) && value > upper) return `\u2264 ${upper}`;
  return "";
}
