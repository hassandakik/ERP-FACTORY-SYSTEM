/** (location, stock item) pairs as a set, for reading or locking many stock rows in one statement. */
import { and, eq, inArray, or, type AnyColumn, type SQL } from "drizzle-orm";

export interface StockRowKey {
  locationId: number;
  stockItemId: number;
}

export const stockRowKey = (locationId: number, stockItemId: number): string => `${locationId}:${stockItemId}`;

/** The distinct pairs, in the order every batched save locks them: by location, then stock item. */
export function sortedStockRowKeys(keys: Iterable<StockRowKey>): StockRowKey[] {
  const distinct = new Map<string, StockRowKey>();
  for (const key of keys) distinct.set(stockRowKey(key.locationId, key.stockItemId), key);
  return [...distinct.values()].sort((a, b) => a.locationId - b.locationId || a.stockItemId - b.stockItemId);
}

/** Matches exactly the given pairs. The caller must pass at least one. */
export function stockRowKeyCondition(
  locationColumn: AnyColumn,
  stockItemColumn: AnyColumn,
  keys: readonly StockRowKey[]
): SQL | undefined {
  const itemsByLocation = new Map<number, number[]>();
  for (const { locationId, stockItemId } of keys) {
    const items = itemsByLocation.get(locationId);
    if (items) items.push(stockItemId);
    else itemsByLocation.set(locationId, [stockItemId]);
  }
  return or(
    ...[...itemsByLocation].map(([locationId, items]) =>
      and(eq(locationColumn, locationId), inArray(stockItemColumn, items))
    )
  );
}

/** Rows per multi-row statement, so a very long document stays below PostgreSQL's bind parameter limit. */
const ROWS_PER_STATEMENT = 1000;

export function statementChunks<T>(rows: readonly T[]): T[][] {
  const chunks: T[][] = [];
  for (let start = 0; start < rows.length; start += ROWS_PER_STATEMENT) {
    chunks.push(rows.slice(start, start + ROWS_PER_STATEMENT));
  }
  return chunks;
}
