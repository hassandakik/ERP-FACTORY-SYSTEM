import { sql } from "drizzle-orm";
import { db, type DbTransaction } from "../../../db";
import { logger } from "../../../lib/logger";
import { toMoney } from "../../../lib/money";
import { resultRows } from "../../../lib/queryResult";
import { setInventoryValuationTx } from "../inventory-balance-writes/inventoryBalanceWrites";
import { stockRepairFailure, type StockRepairFailure } from "./stockRepairFailure";

export type CorruptedInventoryRow = {
  id: number;
  location_id: number;
  stock_item_id: number;
  quantity: string;
  average_rate: string;
  total_value: string;
  location_name?: string | null;
  stock_item_name?: string | null;
};

/** The rate and value a corrupted row is put right to: nothing on hand or a negative value is worth zero. */
export function repairedValuation(row: CorruptedInventoryRow) {
  const qty = toMoney(row.quantity).toNumber();
  const oldRate = toMoney(row.average_rate).toNumber();
  const oldValue = toMoney(row.total_value).toNumber();
  if (qty <= 0 || oldValue < 0) return { qty, oldRate, oldValue, newRate: 0, newValue: 0 };
  return { qty, oldRate, oldValue, newRate: Math.max(oldRate, 0), newValue: oldValue };
}

const IS_CORRUPTED = sql`(
  (CAST(quantity AS DECIMAL) <= 0 AND CAST(total_value AS DECIMAL) > 0.01)
  OR CAST(average_rate AS DECIMAL) < 0
  OR (CAST(quantity AS DECIMAL) > 0 AND CAST(total_value AS DECIMAL) < -0.01)
  OR (CAST(quantity AS DECIMAL) <= 0 AND ABS(CAST(average_rate AS DECIMAL)) > 0.001)
)`;

/** Repairs one row if it is still corrupted once locked; undefined when a document put it right first. */
async function repairRowTx(tx: DbTransaction, companyId: number, id: number) {
  const locked = await tx.execute(
    sql`SELECT id, location_id, stock_item_id, quantity, average_rate, total_value
        FROM inventory WHERE id = ${id} AND company_id = ${companyId} AND ${IS_CORRUPTED} FOR UPDATE`
  );
  const [row] = resultRows<CorruptedInventoryRow>(locked);
  if (!row) return undefined;
  const { qty, oldRate, oldValue, newRate, newValue } = repairedValuation(row);
  await setInventoryValuationTx(tx, {
    companyId,
    locationId: row.location_id,
    stockItemId: row.stock_item_id,
    before: { id: row.id, quantity: row.quantity, averageRate: row.average_rate, totalValue: row.total_value },
    averageRate: newRate.toFixed(2),
    totalValue: newValue.toFixed(2),
    overrideSourceType: "repair-inventory-values",
  });
  return {
    id: row.id,
    locationId: row.location_id,
    stockItemId: row.stock_item_id,
    quantity: qty,
    oldRate,
    oldValue,
    newRate,
    newValue,
  };
}

/**
 * Puts every corrupted row right, each with its evidence in a transaction of
 * its own: one lock at a time cannot deadlock with, or hold up, a document
 * that moves several items. A row that fails is reported and left as it was.
 */
export async function repairCorruptedInventory(companyId: number) {
  const detected = await db.execute(
    sql`SELECT id, location_id, stock_item_id FROM inventory
        WHERE company_id = ${companyId} AND ${IS_CORRUPTED} ORDER BY location_id, stock_item_id`
  );
  const rows = [];
  const failed: StockRepairFailure[] = [];
  for (const found of resultRows<Pick<CorruptedInventoryRow, "id" | "location_id" | "stock_item_id">>(detected)) {
    try {
      const repaired = await db.transaction((tx) => repairRowTx(tx, companyId, found.id));
      if (!repaired) continue;
      rows.push(repaired);
      logger.info(
        `[InventoryRepair] Corrected row id=${repaired.id} loc=${repaired.locationId} item=${repaired.stockItemId}: qty=${repaired.quantity} rate=${repaired.oldRate}->${repaired.newRate} value=${repaired.oldValue}->${repaired.newValue}`
      );
    } catch (error: unknown) {
      failed.push(stockRepairFailure({ locationId: found.location_id, stockItemId: found.stock_item_id }, error));
    }
  }
  return { rows, failed };
}
