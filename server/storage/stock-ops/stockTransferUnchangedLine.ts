/** Matching of an edited stock transfer line against the stored original line. */
import type Decimal from "decimal.js";
import type { StockTransferItem } from "@shared/schema";
import { toInventoryDecimal } from "../../lib/inventoryMath";

/** The stored line with the same source, item, quantity and rate as the requested line, if any. */
export function unchangedOriginalItem(
  existingItems: StockTransferItem[],
  item: { sourceLocationId: number; stockItemId: number },
  quantity: Decimal,
  requestedRate: Decimal
): StockTransferItem | undefined {
  return existingItems.find(
    (oldItem) =>
      oldItem.sourceLocationId === item.sourceLocationId &&
      oldItem.stockItemId === item.stockItemId &&
      toInventoryDecimal(oldItem.quantity).abs().equals(quantity) &&
      toInventoryDecimal(oldItem.rate).equals(requestedRate)
  );
}
