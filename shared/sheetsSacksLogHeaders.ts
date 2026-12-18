import { createColumnHeaderContract } from "./columnHeaderFilters";
import type { HeaderKind } from "./columnHeaderConditions";

/**
 * Column rules for the Sheets & Sacks movement log (`/api/factory/sheets-sacks/log`).
 * The server returns the latest 500 movements of the period (2,000 at most), so
 * it evaluates the rules before that limit. Unit price and value are money and
 * are never rule fields. The log stays newest first and grouped by day, so
 * there is no header sort.
 */
export const sheetsSacksLogHeaderFields = ["item", "type", "action", "packs", "pieces", "notes"] as const;
export type SheetsSacksLogHeaderField = (typeof sheetsSacksLogHeaderFields)[number];
export const sheetsSacksLogHeaderLabels: Record<SheetsSacksLogHeaderField, string> = {
  item: "Item",
  type: "Type",
  action: "Action",
  packs: "Packs",
  pieces: "Pcs",
  notes: "Notes",
};
export const sheetsSacksLogHeaderKinds: Record<SheetsSacksLogHeaderField, HeaderKind> = {
  item: "text",
  type: "text",
  action: "text",
  packs: "number",
  pieces: "number",
  notes: "text",
};
export const sheetsSacksLogHeaderContract = createColumnHeaderContract(
  sheetsSacksLogHeaderFields,
  sheetsSacksLogHeaderKinds,
  true
);
