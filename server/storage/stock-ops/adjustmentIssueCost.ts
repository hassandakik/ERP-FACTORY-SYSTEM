// Extracted from ./updateStockAdjustment.ts
import Decimal from "decimal.js";
import { eq } from "drizzle-orm";
import { type DbTransaction } from "../../db";
import { toInventoryDecimal } from "../../lib/inventoryMath";
import * as schema from "@shared/schema";
import { lockInventoryRow } from "../inventoryRowLock";

export async function adjustmentIssueCost(
  tx: DbTransaction,
  stockItemId: number,
  row: Awaited<ReturnType<typeof lockInventoryRow>> | null
) {
  if (row) return { rate: Decimal.max(toInventoryDecimal(row.average_rate), 0), incomingRate: undefined };
  const [stockItem] = await tx.select().from(schema.stockItems).where(eq(schema.stockItems.id, stockItemId));
  if (!stockItem) throw new Error(`Stock item ${stockItemId} not found.`);
  const extraRate = toInventoryDecimal(stockItem.openingRate);
  if (!extraRate.isPositive()) throw new Error(`Stock item "${stockItem.name}" has no opening rate set.`);

  return { rate: extraRate, incomingRate: extraRate.toNumber() };
}
