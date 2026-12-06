import { createColumnHeaderContract } from "@shared/columnHeaderFilters";
import type { ColumnValues } from "@shared/loadedColumnHeaders";
import type { CombinedStockRow } from "./locationInventoryTypes";

export const combinedInventoryFields = ["name", "category", "totalQty"] as const;
export type CombinedInventoryField = (typeof combinedInventoryFields)[number];
export const combinedInventoryKinds = { name: "text", category: "text", totalQty: "number" } as const;
export const combinedInventoryLabels: Record<CombinedInventoryField, string> = {
  name: "Item Name",
  category: "Category",
  totalQty: "Total Quantity",
};
export const combinedInventoryContract = createColumnHeaderContract(combinedInventoryFields, combinedInventoryKinds);
export const combinedInventoryValues: ColumnValues<CombinedStockRow, CombinedInventoryField> = {
  name: (row) => row.stockItemName || null,
  category: (row) => row.categoryName || null,
  totalQty: (row) => (Number.isFinite(row.totalQty) ? String(row.totalQty) : null),
};
