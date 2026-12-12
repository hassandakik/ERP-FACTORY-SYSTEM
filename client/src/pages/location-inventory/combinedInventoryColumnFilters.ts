import { createColumnHeaderContract } from "@shared/columnHeaderFilters";
import type { ColumnValues } from "@shared/loadedColumnHeaders";
import type { CombinedStockRow } from "./locationInventoryTypes";

export const combinedInventoryFields = ["name", "category", "totalQty"] as const;
export type BaseCombinedInventoryField = (typeof combinedInventoryFields)[number];
export type CombinedInventoryField = BaseCombinedInventoryField | `location:${number}` | "avgCost" | "totalValue";
export const combinedInventoryKinds = { name: "text", category: "text", totalQty: "number" } as const;
export const combinedInventoryLabels: Record<BaseCombinedInventoryField, string> = {
  name: "Item Name",
  category: "Category",
  totalQty: "Total Quantity",
};
export const combinedInventoryContract = createColumnHeaderContract(combinedInventoryFields, combinedInventoryKinds, true);
export const combinedInventoryValues: ColumnValues<CombinedStockRow, BaseCombinedInventoryField> = {
  name: (row) => row.stockItemName || null,
  category: (row) => row.categoryName || null,
  totalQty: (row) => (Number.isFinite(row.totalQty) ? String(row.totalQty) : null),
};
