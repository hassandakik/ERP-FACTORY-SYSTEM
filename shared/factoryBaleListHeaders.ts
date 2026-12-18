import { createColumnHeaderContract } from "./columnHeaderFilters";
import type { HeaderKind } from "./columnHeaderConditions";

/**
 * Column rules for the two server-paged Factory bale lists: Bales History
 * (`/api/factory/bales?page=`) and Master Bales (`/api/factory/master-bales`).
 * The server evaluates them before its count and page, so they cover every
 * bale of the company-scoped toolbar result, not only the loaded page.
 * Weights and counts are quantities; there are no money columns in either list.
 */
export const baleHistoryHeaderFields = ["reference", "product", "article", "quantity", "weight", "status"] as const;
export type BaleHistoryHeaderField = (typeof baleHistoryHeaderFields)[number];
export const baleHistoryHeaderLabels: Record<BaleHistoryHeaderField, string> = {
  reference: "Ref #",
  product: "Product",
  article: "Article",
  quantity: "Qty",
  weight: "Weight (kg)",
  status: "Status",
};
export const baleHistoryHeaderKinds: Record<BaleHistoryHeaderField, HeaderKind> = {
  reference: "text",
  product: "text",
  article: "text",
  quantity: "number",
  weight: "number",
  status: "text",
};
export const baleHistoryHeaderContract = createColumnHeaderContract(
  baleHistoryHeaderFields,
  baleHistoryHeaderKinds,
  true
);

export const masterBaleHeaderFields = [
  "reference",
  "product",
  "location",
  "date",
  "original",
  "allocated",
  "remaining",
  "sacks",
  "status",
  "notes",
] as const;
export type MasterBaleHeaderField = (typeof masterBaleHeaderFields)[number];
export const masterBaleHeaderLabels: Record<MasterBaleHeaderField, string> = {
  reference: "Reference",
  product: "Product",
  location: "Location",
  date: "Date",
  original: "Original kg",
  allocated: "Allocated kg",
  remaining: "Remaining kg",
  sacks: "Sacks",
  status: "Status",
  notes: "Notes",
};
export const masterBaleHeaderKinds: Record<MasterBaleHeaderField, HeaderKind> = {
  reference: "text",
  product: "text",
  location: "text",
  date: "date",
  original: "number",
  allocated: "number",
  remaining: "number",
  sacks: "number",
  status: "text",
  notes: "text",
};
export const masterBaleHeaderContract = createColumnHeaderContract(masterBaleHeaderFields, masterBaleHeaderKinds, true);
