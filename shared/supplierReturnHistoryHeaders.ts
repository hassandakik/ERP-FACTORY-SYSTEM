import { createColumnHeaderContract } from "./columnHeaderFilters";
import type { HeaderKind } from "./columnHeaderConditions";

/**
 * Column rules for the supplier-return batch history
 * (`/api/erp/supplier-returns/history`). The server lists the 200 newest
 * batches, so it evaluates the rules before that cap and reports how many
 * batches matched. Supplier credit and inventory reduction are money and are
 * never rule fields. The history stays newest first (no header sort).
 */
export const supplierReturnHistoryHeaderFields = ["batch", "date", "file", "reason", "by", "lines", "bales"] as const;
export type SupplierReturnHistoryHeaderField = (typeof supplierReturnHistoryHeaderFields)[number];
export const supplierReturnHistoryHeaderLabels: Record<SupplierReturnHistoryHeaderField, string> = {
  batch: "Batch",
  date: "Date",
  file: "File / reference",
  reason: "Reason",
  by: "By",
  lines: "Lines",
  bales: "Bales removed",
};
export const supplierReturnHistoryHeaderKinds: Record<SupplierReturnHistoryHeaderField, HeaderKind> = {
  batch: "text",
  date: "date",
  file: "text",
  reason: "text",
  by: "text",
  lines: "number",
  bales: "number",
};
export const supplierReturnHistoryHeaderContract = createColumnHeaderContract(
  supplierReturnHistoryHeaderFields,
  supplierReturnHistoryHeaderKinds,
  true
);
