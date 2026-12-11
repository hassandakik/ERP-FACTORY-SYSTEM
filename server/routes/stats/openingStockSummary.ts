// Extracted from ./statsReportsRoutes.ts (opening vs closing stock summaries by group and by item).
import type Decimal from "decimal.js";
import { addInventoryValues, divideInventoryValues, toInventoryDecimal } from "../../lib/inventoryMath";
import { countedStockRowValue } from "../../services/inventory/stock-valuation/stockValuation";
import type { stockGroups, stockItems } from "@shared/schema";

type CountedStock = { quantity: Decimal; totalValue: Decimal };
type InventoryValueRow = { stockItemId: number; quantity: string; totalValue: string };
type OpeningClosingRow = { opening: { quantity: number; value: number }; closing: { quantity: number; value: number } };

/** Counted quantity and value per stock item across the inventory rows. */
export function sumCountedStockByItem(inventoryData: InventoryValueRow[]) {
  const inventoryByItem = new Map<number, CountedStock>();
  for (const record of inventoryData) {
    const existing = inventoryByItem.get(record.stockItemId) || {
      quantity: toInventoryDecimal(0),
      totalValue: toInventoryDecimal(0),
    };
    existing.quantity = addInventoryValues(existing.quantity, record.quantity);
    existing.totalValue = addInventoryValues(
      existing.totalValue,
      countedStockRowValue(record.quantity, record.totalValue)
    );
    inventoryByItem.set(record.stockItemId, existing);
  }
  return inventoryByItem;
}

/** Opening (item master) and closing (counted) stock per group, keeping groups with any quantity. */
export function summarizeOpeningStockGroups(
  allStockGroups: (typeof stockGroups.$inferSelect)[],
  allStockItems: (typeof stockItems.$inferSelect)[],
  inventoryByItem: Map<number, CountedStock>
) {
  return allStockGroups
    .map((group) => {
      const groupItems = allStockItems.filter((item) => item.stockGroupId === group.id);
      const openingQty = addInventoryValues(...groupItems.map((item) => item.openingQty));
      const openingValue = addInventoryValues(...groupItems.map((item) => item.openingValue));
      const closingQty = addInventoryValues(...groupItems.map((item) => inventoryByItem.get(item.id)?.quantity));
      const closingValue = addInventoryValues(...groupItems.map((item) => inventoryByItem.get(item.id)?.totalValue));
      return {
        id: group.id,
        code: group.code,
        name: group.name,
        opening: {
          quantity: openingQty.toNumber(),
          rate: openingQty.isPositive() ? divideInventoryValues(openingValue, openingQty).toNumber() : 0,
          value: openingValue.toNumber(),
        },
        closing: {
          quantity: closingQty.toNumber(),
          rate: closingQty.isPositive() ? divideInventoryValues(closingValue, closingQty).toNumber() : 0,
          value: closingValue.toNumber(),
        },
        itemCount: groupItems.length,
      };
    })
    .filter((group) => group.opening.quantity > 0 || group.closing.quantity > 0);
}

/** Opening (item master) and closing (counted) stock per item of one group, keeping items with any quantity. */
export function summarizeOpeningStockItems(
  groupItems: (typeof stockItems.$inferSelect)[],
  inventoryByItem: Map<number, CountedStock>
) {
  return groupItems
    .map((item) => {
      const openingQuantity = toInventoryDecimal(item.openingQty);
      const openingRate = toInventoryDecimal(item.openingRate);
      const openingValue = toInventoryDecimal(item.openingValue);
      const current = inventoryByItem.get(item.id) || {
        quantity: toInventoryDecimal(0),
        totalValue: toInventoryDecimal(0),
      };
      return {
        id: item.id,
        code: item.code,
        name: item.name,
        uom: item.uom,
        opening: {
          quantity: openingQuantity.toNumber(),
          rate: openingRate.toNumber(),
          value: openingValue.toNumber(),
        },
        closing: {
          quantity: current.quantity.toNumber(),
          rate: current.quantity.isPositive()
            ? divideInventoryValues(current.totalValue, current.quantity).toNumber()
            : 0,
          value: current.totalValue.toNumber(),
        },
      };
    })
    .filter((item) => item.opening.quantity > 0 || item.closing.quantity > 0);
}

/** Opening and closing quantity/value totals of summary rows. */
export function openingClosingGrandTotal(rows: OpeningClosingRow[]) {
  return {
    opening: {
      quantity: addInventoryValues(...rows.map((row) => row.opening.quantity)).toNumber(),
      value: addInventoryValues(...rows.map((row) => row.opening.value)).toNumber(),
    },
    closing: {
      quantity: addInventoryValues(...rows.map((row) => row.closing.quantity)).toNumber(),
      value: addInventoryValues(...rows.map((row) => row.closing.value)).toNumber(),
    },
  };
}
