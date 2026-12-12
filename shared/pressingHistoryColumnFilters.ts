import { createColumnHeaderContract } from "./columnHeaderFilters";
import type { HeaderKind } from "./columnHeaderConditions";
import { PRESSING_TIME_ZONE } from "./pressingTimeZone";

export const pressingHistoryFields = ["referenceNumber", "articleCode", "productName", "weightKg", "operatorName", "confirmedAt", "productionDate", "bales", "firstScanAt", "lastScanAt"] as const;
export type PressingHistoryField = typeof pressingHistoryFields[number];
export const pressingHistoryKinds: Record<PressingHistoryField, HeaderKind> = {
  referenceNumber: "text", articleCode: "text", productName: "text", weightKg: "number", operatorName: "text",
  confirmedAt: "text", productionDate: "date", bales: "number", firstScanAt: "text", lastScanAt: "text",
};
export function pressingHistoryColumns(mode: "detailed" | "condensed"): readonly PressingHistoryField[] {
  return mode === "detailed"
    ? ["referenceNumber","articleCode","productName","weightKg","operatorName","confirmedAt"]
    : ["productionDate","operatorName","productName","bales","weightKg","firstScanAt","lastScanAt"];
}
export function pressingHistoryContract(mode: "detailed" | "condensed") {
  return createColumnHeaderContract<PressingHistoryField>(pressingHistoryColumns(mode), pressingHistoryKinds);
}
export const pressingHistoryLabels: Record<PressingHistoryField, string> = {
  referenceNumber: "Reference", articleCode: "Article", productName: "Product", weightKg: "KG", operatorName: "Worker",
  confirmedAt: "Scan time (Beirut)", productionDate: "Day", bales: "Items", firstScanAt: "First scan (Beirut)", lastScanAt: "Last scan (Beirut)",
};
type Row = Partial<Record<PressingHistoryField, unknown>>;
const text = (value: unknown): string | null => value === null || value === undefined || String(value).trim() === "" ? null : String(value);
const numeric = (value: unknown): string | null => text(value) !== null && Number.isFinite(Number(value)) ? String(Number(value)) : null;
const timeFormatter = new Intl.DateTimeFormat("en-GB", { timeZone: PRESSING_TIME_ZONE, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit", hourCycle: "h23" });
/** ISO-shaped Beirut wall clock text makes both matching and sorting unambiguous. */
export function pressingHistoryTime(value: unknown): string | null {
  if (!value) return null;
  const date = value instanceof Date ? value : new Date(String(value));
  if (!Number.isFinite(date.getTime())) return null;
  const parts = Object.fromEntries(timeFormatter.formatToParts(date).map(part => [part.type, part.value]));
  return parts.year + "-" + parts.month + "-" + parts.day + " " + parts.hour + ":" + parts.minute + ":" + parts.second;
}
export const pressingHistoryValues: Record<PressingHistoryField, (row: Row) => string | null> = {
  referenceNumber: row => text(row.referenceNumber), articleCode: row => text(row.articleCode),
  productName: row => text(row.productName), weightKg: row => numeric(row.weightKg),
  operatorName: row => text(row.operatorName) || "Display name not set",
  confirmedAt: row => pressingHistoryTime(row.confirmedAt), productionDate: row => text(row.productionDate),
  bales: row => numeric(row.bales), firstScanAt: row => pressingHistoryTime(row.firstScanAt), lastScanAt: row => pressingHistoryTime(row.lastScanAt),
};
