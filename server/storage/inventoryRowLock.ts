/**
 * Read one inventory row under a row-level lock.
 *
 * Stock transfers, adjustments and container offloads all read-modify-write the
 * same inventory row, so they must serialize on it. `SELECT ... FOR UPDATE` is
 * not expressible through the query builder, so the read is raw SQL — but the
 * transaction handle supports a typed `execute`, and every call site was
 * casting it to `any` and then indexing an untyped object.
 *
 * Naming the row shape once here means each caller gets the same checked
 * result, and the numeric columns are declared as the decimal strings the
 * driver really returns rather than being assumed to be numbers.
 */
import { asc, sql } from "drizzle-orm";
import { inventory } from "@shared/schema";
import type { DbTransaction, RawQueryRow } from "../db";
import {
  sortedStockRowKeys,
  stockRowKey,
  stockRowKeyCondition,
  type StockRowKey,
} from "../services/inventory/stock-batch/stockRowKeys";

/**
 * The locked row, keyed by database column name because this is a raw query.
 *
 * All four columns are NOT NULL in the schema, and the three numeric ones are
 * `decimal`, which node-postgres returns as a string to preserve precision.
 */
export interface LockedInventoryRow {
  id: number;
  quantity: string;
  average_rate: string;
  total_value: string;
}

export async function lockInventoryRow(
  tx: DbTransaction,
  locationId: number,
  stockItemId: number
): Promise<LockedInventoryRow | undefined> {
  const result = await tx.execute<RawQueryRow<LockedInventoryRow>>(
    sql`SELECT id, quantity, average_rate, total_value
        FROM inventory
        WHERE location_id = ${locationId} AND stock_item_id = ${stockItemId}
        FOR UPDATE`
  );
  return result.rows[0];
}

/**
 * lockInventoryRow for every row a document touches, in one statement. The
 * rows are locked in (location, stock item) order whatever order the document
 * names them in; a row that does not exist is absent from the result, which is
 * keyed by stockRowKey(locationId, stockItemId).
 */
export async function lockInventoryRows(
  tx: DbTransaction,
  keys: Iterable<StockRowKey>
): Promise<Map<string, LockedInventoryRow>> {
  const ordered = sortedStockRowKeys(keys);
  if (ordered.length === 0) return new Map();
  const rows = await tx
    .select({
      id: inventory.id,
      locationId: inventory.locationId,
      stockItemId: inventory.stockItemId,
      quantity: inventory.quantity,
      average_rate: inventory.averageRate,
      total_value: inventory.totalValue,
    })
    .from(inventory)
    .where(stockRowKeyCondition(inventory.locationId, inventory.stockItemId, ordered))
    .orderBy(asc(inventory.locationId), asc(inventory.stockItemId))
    .for("update");
  return new Map(
    rows.map(({ locationId, stockItemId, ...balance }) => [stockRowKey(locationId, stockItemId), balance])
  );
}
