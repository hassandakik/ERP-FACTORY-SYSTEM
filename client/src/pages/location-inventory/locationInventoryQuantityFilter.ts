import type { InventoryItem } from "./locationInventoryTypes";

export const quantityFilterOptions = ["0", "1", "2", "3", "4", "5", "6", "7", "8", "9", "10+", "negative"] as const;
export type QuantityFilter = (typeof quantityFilterOptions)[number];

export function filterLocationInventoryItems(
  items: InventoryItem[],
  selected: readonly QuantityFilter[],
  showZeroStock: boolean,
  showNegativeStock: boolean
): InventoryItem[] {
  return items.filter((item) => {
    const quantity = Number(item.quantity);
    if (!Number.isFinite(quantity)) return false;
    if (selected.length === 0) {
      return (showZeroStock || quantity !== 0) && (!showNegativeStock || quantity < 0);
    }
    return selected.some((option) => {
      if (option === "10+") return quantity >= 10;
      if (option === "negative") return quantity < 0;
      return quantity === Number(option);
    });
  });
}
