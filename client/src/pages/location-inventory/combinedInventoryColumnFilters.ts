import { createColumnHeaderContract } from "@shared/columnHeaderFilters";
import type { ColumnValues } from "@shared/loadedColumnHeaders";
import type { CombinedStockRow } from "./locationInventoryTypes";

export const combinedInventoryFields = ["name", "category"] as const;
export type CombinedInventoryField = (typeof combinedInventoryFields)[number];
export const combinedInventoryContract = createColumnHeaderContract(combinedInventoryFields);
export const combinedInventoryValues: ColumnValues<CombinedStockRow, CombinedInventoryField> = {
  name: (row) => row.stockItemName || null,
  category: (row) => row.categoryName || null,
};
