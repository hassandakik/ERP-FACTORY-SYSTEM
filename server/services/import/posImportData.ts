import { subtractInventoryValues, toInventoryDecimal } from "../../lib/inventoryMath";
import { inventory } from "@shared/schema";
import { noteRemainingStockWarning } from "../inventory/remainingStockWarning";

/** Puts the stock left after the sale on the row, with a warning when it reaches zero or goes negative. */
export function describeStockAfterPosSale({
  inventoryItem,
  item,
  validatedItem,
  stockItem,
  warnings,
}: {
  inventoryItem: (typeof inventory.$inferSelect)[];
  item: { quantity: string | number };
  validatedItem: Record<string, unknown>;
  stockItem: { uom: string; name: string };
  warnings: string[];
}) {
  if (inventoryItem.length > 0) {
    const costPrice = toInventoryDecimal(inventoryItem[0].averageRate);
    const currentQty = toInventoryDecimal(inventoryItem[0].quantity);
    const saleQty = toInventoryDecimal(item.quantity);
    const remainingQty = subtractInventoryValues(currentQty, saleQty);
    validatedItem.costPrice = costPrice.toNumber();
    validatedItem.currentStock = currentQty.toNumber();
    validatedItem.remainingStock = remainingQty.toNumber();

    noteRemainingStockWarning({ row: validatedItem, warnings }, stockItem, currentQty, saleQty);
  } else {
    validatedItem.currentStock = 0;
    validatedItem.remainingStock = toInventoryDecimal(item.quantity).negated().toNumber();
    validatedItem.warning = "No stock at this location, will go negative";
    warnings.push(`${stockItem.name}: No stock at this location (Selling: ${item.quantity} ${stockItem.uom})`);
  }
}
