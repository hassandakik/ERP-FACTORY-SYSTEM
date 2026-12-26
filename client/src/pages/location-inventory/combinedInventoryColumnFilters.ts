import { createColumnHeaderContract } from "@shared/columnHeaderFilters";
import type { ColumnValues } from "@shared/loadedColumnHeaders";
import type { CombinedStockRow } from "./locationInventoryTypes";
import { locationInventoryText } from "@/i18n/catalog/location-inventory";

export const combinedInventoryFields = ["name", "category", "totalQty"] as const;
export type BaseCombinedInventoryField = (typeof combinedInventoryFields)[number];
export type CombinedInventoryField = BaseCombinedInventoryField | `location:${number}` | "avgCost" | "totalValue";
export const combinedInventoryKinds = { name: "text", category: "text", totalQty: "number" } as const;
export const combinedInventoryLabels: Record<BaseCombinedInventoryField, string> = {
  get name() {
    return locationInventoryText("location-inventory.itemName");
  },
  get category() {
    return locationInventoryText("location-inventory.category");
  },
  get totalQty() {
    return locationInventoryText("location-inventory.totalQuantity");
  },
};
export const combinedInventoryContract = createColumnHeaderContract(
  combinedInventoryFields,
  combinedInventoryKinds,
  true
);
export const combinedInventoryValues: ColumnValues<CombinedStockRow, BaseCombinedInventoryField> = {
  name: (row) => row.stockItemName || null,
  category: (row) => row.categoryName || null,
  totalQty: (row) => (Number.isFinite(row.totalQty) ? String(row.totalQty) : null),
};
