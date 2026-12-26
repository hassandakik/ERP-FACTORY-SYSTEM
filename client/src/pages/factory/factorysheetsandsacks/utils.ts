import { interfaceLocale } from "@/lib/format/formatSettings";
import { labelSet } from "@/i18n/labelSet";
import { factoryStockText } from "@/i18n/catalog/factory-stock";
/**
 * Pure helpers and lookup tables for the FactorySheetsAndSacks page.
 *
 * Extracted from FactorySheetsAndSacks.tsx during the Phase 4 god-file split.
 */

export const TYPES = ["Sheet", "Sack", "Other"] as const;
/** What the user reads for each stored type. */
export const TYPE_LABELS: Readonly<Record<string, string>> = labelSet(
  { Sheet: "factory-stock.sheet", Sack: "factory-stock.sack", Other: "factory-stock.other" },
  factoryStockText
);

export const COLOR_PRESETS = [
  {
    get label() {
      return factoryStockText("factory-stock.none");
    },
    value: "",
  },
  {
    get label() {
      return factoryStockText("factory-stock.purple");
    },
    value: "#9b59b6",
  },
  {
    get label() {
      return factoryStockText("factory-stock.green");
    },
    value: "#27ae60",
  },
  {
    get label() {
      return factoryStockText("factory-stock.yellow");
    },
    value: "#f1c40f",
  },
  {
    get label() {
      return factoryStockText("factory-stock.orange");
    },
    value: "#e67e22",
  },
  {
    get label() {
      return factoryStockText("factory-stock.red");
    },
    value: "#e74c3c",
  },
  {
    get label() {
      return factoryStockText("factory-stock.blue");
    },
    value: "#2980b9",
  },
  {
    get label() {
      return factoryStockText("factory-stock.white");
    },
    value: "#dde3ea",
  },
  {
    get label() {
      return factoryStockText("factory-stock.black");
    },
    value: "#2c3e50",
  },
  {
    get label() {
      return factoryStockText("factory-stock.olive");
    },
    value: "#6d7d3b",
  },
  {
    get label() {
      return factoryStockText("factory-stock.teal");
    },
    value: "#16a085",
  },
] as const;

export function fmtInt(n: string | number | null | undefined) {
  if (n == null || n === "") return "—";
  const v = parseInt(String(n));
  return isNaN(v) ? "—" : v.toLocaleString("en-US");
}

export function fmtDate(iso: string) {
  return new Date(iso).toLocaleDateString(interfaceLocale(), { month: "short", day: "numeric", year: "numeric" });
}

export function fmtDateTime(iso: string) {
  return new Date(iso).toLocaleString(interfaceLocale(), {
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

export function isoDate(d: Date) {
  // Use local calendar date, not UTC, so presets match the user's clock
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

export function localDayOf(iso: string) {
  // Group log entries by local calendar day
  return isoDate(new Date(iso));
}

export function isLight(hex: string): boolean {
  const r = parseInt(hex.slice(1, 3), 16);
  const g = parseInt(hex.slice(3, 5), 16);
  const b = parseInt(hex.slice(5, 7), 16);
  return (r * 299 + g * 587 + b * 114) / 1000 > 155;
}
