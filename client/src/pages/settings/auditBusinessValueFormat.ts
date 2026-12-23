// Extracted from ./AuditLogUtils.tsx: display formatting of audited business values.
import { BUSINESS_FIELD_LABELS, fieldLabel, fmtDate } from "./normalizeAuditChanges";
import { formatNumber } from "@/lib/format/numbers";

function formatPlainNumber(value: unknown, maximumFractionDigits = 6): string | null {
  const n = typeof value === "number" ? value : Number(String(value));
  if (!Number.isFinite(n)) return null;
  return n.toLocaleString(undefined, { maximumFractionDigits });
}

function fmtFlagValue(field: string, value: unknown): string | null {
  if (field === "optional") return value ? "Optional" : "Active";
  if (typeof value === "boolean") return value ? "Yes" : "No";
  return null;
}

function fmtTimestampValue(field: string, value: unknown): string | null {
  if (field === "occurredAt" && (typeof value === "number" || /^\d{11,}$/.test(String(value)))) {
    return fmtDate(Number(value));
  }
  return null;
}

function fmtDateLikeValue(lowerField: string, value: unknown): string | null {
  if (!(
    // "updated" is a count of records, not a date
    /date(?!d)/.test(lowerField) ||
    lowerField.endsWith("at") ||
    (typeof value === "string" && /^\d{4}-\d{2}-\d{2}(?:[T\s]|$)/.test(value))
  )) {
    return null;
  }
  const date = new Date(String(value));
  if (Number.isNaN(date.getTime())) return null;
  return /[T\s]\d{2}:\d{2}/.test(String(value)) || lowerField.endsWith("at")
    ? fmtDate(date)
    : date.toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" });
}

function fmtNumericValue(lowerField: string, value: unknown): string | null {
  if (/amount|balance|total|price|cost|debit|credit/.test(lowerField)) {
    const n = Number(String(value));
    if (Number.isFinite(n)) {
      return formatNumber(n, { minimumFractionDigits: 2, maximumFractionDigits: 2 });
    }
  }

  if (/rate|quantity|weight|count|rows|updated|skipped/.test(lowerField)) {
    return formatPlainNumber(value);
  }
  return null;
}

function fmtArrayValue(value: unknown[]): string {
  if (value.length === 0) return "None";
  if (value.every((item) => item === null || ["string", "number", "boolean"].includes(typeof item))) {
    return value.map((item) => String(item)).join(", ");
  }
  return `${value.length} item${value.length !== 1 ? "s" : ""}`;
}

function fmtObjectValue(value: object): string {
  const entries = Object.entries(value);
  if (entries.length === 0) return "—";
  const preview = entries
    .slice(0, 4)
    .map(([key, nested]) => `${BUSINESS_FIELD_LABELS[key] || fieldLabel(key)}: ${fmtBusinessValue(key, nested)}`)
    .join("; ");
  return entries.length > 4 ? `${preview}; +${entries.length - 4} more` : preview;
}

function fmtStructuredValue(field: string, value: unknown): string {
  if (field === "action" && typeof value === "string") {
    return fieldLabel(value);
  }
  if (Array.isArray(value)) return fmtArrayValue(value);
  if (typeof value === "object") return fmtObjectValue(value as object);
  return String(value);
}

export function fmtBusinessValue(field: string, value: unknown): string {
  if (value === null || value === undefined || value === "") return "—";
  const lowerField = field.toLowerCase();
  return (
    fmtFlagValue(field, value) ??
    fmtTimestampValue(field, value) ??
    fmtDateLikeValue(lowerField, value) ??
    fmtNumericValue(lowerField, value) ??
    fmtStructuredValue(field, value)
  );
}
