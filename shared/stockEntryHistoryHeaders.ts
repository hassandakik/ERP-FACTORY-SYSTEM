import { createColumnHeaderContract } from "./columnHeaderFilters";
import type { HeaderKind } from "./columnHeaderConditions";

/**
 * Column rules for Stock Entry History (`/api/factory/bales/stock-entry-history`
 * with paging). Every field is a key of the date / location / worker / product
 * group the list pages, so a rule keeps or drops whole groups and the server
 * runs it before its group count and LIMIT/OFFSET. The list keeps its date and
 * worker order (the condensed view regroups by worker), so there is no header
 * sort. Bale counts and weights are totals, not rule fields; there are no money
 * columns.
 */
export const stockEntryHistoryHeaderFields = ["date", "location", "worker", "product", "article"] as const;
export type StockEntryHistoryHeaderField = (typeof stockEntryHistoryHeaderFields)[number];
export const stockEntryHistoryHeaderLabels: Record<StockEntryHistoryHeaderField, string> = {
  date: "Date",
  location: "Location",
  worker: "Worker",
  product: "Product",
  article: "Article",
};
export const stockEntryHistoryHeaderKinds: Record<StockEntryHistoryHeaderField, HeaderKind> = {
  date: "date",
  location: "text",
  worker: "text",
  product: "text",
  article: "text",
};
export const stockEntryHistoryHeaderContract = createColumnHeaderContract(
  stockEntryHistoryHeaderFields,
  stockEntryHistoryHeaderKinds,
  true
);
