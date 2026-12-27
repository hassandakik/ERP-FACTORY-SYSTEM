import { and, eq, inArray, isNull } from "drizzle-orm";
import { db } from "../../db";
import { z } from "zod";
import { emptyQuery, type RequestSchemas } from "../../lib/validateRequest";
import { factoryBaleMirrorStockItemIds } from "../accounting/perpetualInventory/factoryValuation";
import { countedStockRowValue } from "../inventory/stock-valuation/stockValuation";
import { inventory, locations } from "@shared/schema";
import type Decimal from "decimal.js";
import { MoneyDecimal, toMoney } from "../../lib/money";

export const TRANSFER_CLOSING_STOCK_RETIRED_MESSAGE =
  "Transferring closing stock to another company has been retired: it moved stock value with no journal in either company. Use stock documents or the opening inventory journal instead.";

export type StockTotal = { quantity: Decimal; totalValue: Decimal };

export const ZERO = new MoneyDecimal(0);

export const NO_STOCK: StockTotal = { quantity: ZERO, totalValue: ZERO };

/** Adds an exact quantity and value to a stock item's running total. */
export function addStock(target: Map<number, StockTotal>, stockItemId: number, quantity: Decimal, value: Decimal) {
  const existing = target.get(stockItemId) ?? NO_STOCK;
  target.set(stockItemId, {
    quantity: existing.quantity.plus(quantity),
    totalValue: existing.totalValue.plus(value),
  });
}

/** Total value over quantity, or 0 when there is no positive quantity. */
export function averageRate({ quantity, totalValue }: StockTotal): Decimal {
  return quantity.greaterThan(0) ? totalValue.dividedBy(quantity) : ZERO;
}

/**
 * Stock by item over every non-deleted location of the company (active or
 * inactive), each row valued as the stock valuation counts it
 * (countedStockRowValue: total_value of a row holding stock, never negative)
 * and bale-mirror items at zero value (the factory values those bales), so
 * the report totals equal companyStockValuation().total (wave 11).
 */
export async function countedInventoryByItem(
  companyId: number,
  itemIds?: number[],
  executor: import("../../db").DatabaseOrTransaction = db
): Promise<Map<number, StockTotal>> {
  const conditions = [eq(locations.companyId, companyId), isNull(locations.deletedAt)];
  if (itemIds) conditions.push(inArray(inventory.stockItemId, itemIds));
  const rows = await executor
    .select({
      stockItemId: inventory.stockItemId,
      quantity: inventory.quantity,
      totalValue: inventory.totalValue,
    })
    .from(inventory)
    .innerJoin(locations, eq(inventory.locationId, locations.id))
    .where(and(...conditions))
    .execute();
  const mirror = await factoryBaleMirrorStockItemIds(executor, companyId);
  const byItem = new Map<number, StockTotal>();
  for (const row of rows) {
    const value = mirror.has(row.stockItemId) ? ZERO : countedStockRowValue(row.quantity, row.totalValue);
    addStock(byItem, row.stockItemId, toMoney(row.quantity), value);
  }
  return byItem;
}

// The transfer is retired (410); the fields below are what tests/erp-stock-paths.test.ts
// and the retired client sent, accepted so the route keeps answering 410.
export const transferClosingStockInput = {
  query: emptyQuery,
  body: z.union([
    z.undefined(),
    z.strictObject({ targetCompanyId: z.unknown().optional(), asOfDate: z.unknown().optional() }),
  ]),
} satisfies RequestSchemas;
