import { fetchStockItemDetails as readStockItemDetails } from "@/lib/api/stockItemsReads";

import type { StockItemDetails } from "./useStockItemDetailStateTypes";

/** One stock item's movement details for the period; null when the item does not exist. */
export function fetchStockItemDetails(
  itemId: number | null,
  fromDate: string,
  toDate: string
): Promise<StockItemDetails | null> {
  return readStockItemDetails<StockItemDetails>(itemId, fromDate, toDate);
}
