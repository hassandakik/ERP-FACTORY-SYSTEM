import type Decimal from "decimal.js";
import { MoneyDecimal } from "../../lib/money";
import { type Row } from "./dispatchTripFinancialSourceHelpers";
import { refuse } from "./DispatchFinancialSourceError";
export function decimal(value: unknown, places: number, label: string): Decimal {
  const str = String(value ?? "");
  if (!/^(?:0|[1-9][0-9]*)(?:\.[0-9]+)?$/.test(str)) {
    refuse("MANIFEST_INVALID", label + " must be a non-negative decimal");
  }
  const result = new MoneyDecimal(str);
  if (!result.isFinite() || result.isNegative() || result.decimalPlaces() > places) {
    refuse("MANIFEST_INVALID", label + " has invalid precision or amount");
  }
  return result;
}

export function articleCode(value: unknown): string {
  const code = typeof value === "string" ? value.trim().toUpperCase() : "";
  if (!code || code.length > 50) refuse("ARTICLE_CODE_MISSING", "Every signed bale needs a valid article code");
  return code;
}

export function signedManifestRows(manifest: unknown): Row[] {
  if (!Array.isArray(manifest) || manifest.length === 0) {
    refuse("MANIFEST_UNAVAILABLE", "No saved bale-level closure manifest is available for financial posting");
  }
  return manifest.map((row) => {
    if (!row || typeof row !== "object" || Array.isArray(row)) {
      refuse("MANIFEST_INVALID", "Closure contains an invalid saved scan");
    }
    return row as Row;
  });
}
