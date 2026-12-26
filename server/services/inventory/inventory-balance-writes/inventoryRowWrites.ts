/**
 * Named single-row writes of `inventory` for the few flows that work from their
 * own recorded balances instead of a stock movement: the linked-receipt
 * corrections, the SP migration's copy and undo, the older container offload
 * and the removal of rows whose item is being deleted.
 *
 * Each one is a single statement with the caller's own guard. The caller owns
 * the transaction and the row lock, and decides what a missed guard means from
 * the number of rows returned.
 */
import { eq, sql } from "drizzle-orm";
import type { PoolClient } from "pg";
import * as schema from "@shared/schema";
import type { DbTransaction } from "../../../db";
import { resultRows } from "../../../lib/queryResult";
import type { TxOrDb } from "../../../inventoryHelperCreateNegativeLayer";

export interface InventoryRowKey {
  companyId: number;
  locationId: number;
  stockItemId: number;
}

/** A balance as recorded in a receipt's evidence; costMemory is the row's average_rate. */
export interface RecordedInventoryBalance {
  quantity: string;
  totalValue: string;
  costMemory: string;
}

/**
 * Sets the cost memory (average_rate) of a row that still holds exactly the
 * given quantity and value. Returns false when it does not.
 */
export async function setInventoryCostMemoryTx(
  tx: TxOrDb,
  key: InventoryRowKey,
  held: Pick<RecordedInventoryBalance, "quantity" | "totalValue">,
  costMemory: string
): Promise<boolean> {
  const updated = await tx.execute(sql`UPDATE public.inventory SET average_rate=${costMemory}
      WHERE company_id=${key.companyId} AND location_id=${key.locationId} AND stock_item_id=${key.stockItemId}
        AND quantity=${held.quantity} AND total_value=${held.totalValue} RETURNING id`);
  return resultRows(updated).length === 1;
}

/**
 * Puts a row that still holds exactly `held` back to `before`, or deletes it
 * when it did not exist before. Returns false when the row changed since.
 */
export async function restoreRecordedInventoryBalanceTx(
  tx: TxOrDb,
  key: InventoryRowKey,
  held: RecordedInventoryBalance,
  before: RecordedInventoryBalance | null
): Promise<boolean> {
  const target = sql`location_id=${key.locationId}
      AND stock_item_id=${key.stockItemId} AND quantity=${held.quantity}
      AND total_value=${held.totalValue} AND average_rate=${held.costMemory}`;
  const written = await tx.execute(
    before
      ? sql`UPDATE public.inventory SET quantity=${before.quantity}, total_value=${before.totalValue},
          average_rate=${before.costMemory}, last_updated=now()
          WHERE company_id=${key.companyId} AND ${target} RETURNING id`
      : sql`DELETE FROM public.inventory WHERE company_id=${key.companyId} AND ${target} RETURNING id`
  );
  return resultRows(written).length === 1;
}

/** Inserts a row at the values given; last_updated is the column default. Returns the new row's id. */
export async function insertInventoryBalanceTx(
  tx: TxOrDb,
  key: InventoryRowKey,
  balance: { quantity: string; averageRate: string; totalValue: string }
): Promise<unknown> {
  const inserted = await tx.execute(sql`
    INSERT INTO inventory (company_id, location_id, stock_item_id, quantity, average_rate, total_value)
    VALUES (${key.companyId}, ${key.locationId}, ${key.stockItemId},
            ${balance.quantity}, ${balance.averageRate}, ${balance.totalValue})
    RETURNING id
  `);
  return resultRows(inserted)[0].id;
}

/** The same insert, leaving a row that already exists at that location alone. Undefined when one does. */
export async function insertInventoryBalanceIfAbsent(
  executor: TxOrDb,
  key: InventoryRowKey,
  balance: { quantity: string; averageRate: string; totalValue: string }
): Promise<unknown> {
  const inserted = await executor.execute(sql`
    INSERT INTO inventory (company_id, location_id, stock_item_id, quantity, average_rate, total_value)
    VALUES (${key.companyId}, ${key.locationId}, ${key.stockItemId},
            ${balance.quantity}, ${balance.averageRate}, ${balance.totalValue})
    ON CONFLICT (location_id, stock_item_id) DO NOTHING
    RETURNING id
  `);
  return resultRows(inserted)[0]?.id;
}

/** Overwrites a company's row with a recorded balance, leaving last_updated as it is. */
export async function overwriteInventoryBalanceTx(
  tx: TxOrDb,
  row: { id: number; companyId: number },
  balance: { quantity: unknown; averageRate: unknown; totalValue: unknown }
): Promise<void> {
  await tx.execute(sql`
    UPDATE inventory
    SET quantity = ${balance.quantity},
        average_rate = ${balance.averageRate},
        total_value = ${balance.totalValue}
    WHERE id = ${row.id} AND company_id = ${row.companyId}
  `);
}

/** Deletes a company's row by id. */
export async function deleteInventoryRowTx(tx: TxOrDb, row: { id: number; companyId: number }): Promise<void> {
  await tx.execute(sql`DELETE FROM inventory WHERE id = ${row.id} AND company_id = ${row.companyId}`);
}

/** The older container offload's receipt onto a row it holds locked. */
export async function updateOffloadedInventoryRowTx(
  tx: Pick<DbTransaction, "update">,
  rowId: number,
  balance: { quantity: string; averageRate: string; totalValue: string }
): Promise<void> {
  await tx
    .update(schema.inventory)
    .set({ ...balance, lastUpdated: new Date() })
    .where(eq(schema.inventory.id, rowId));
}

/** The older container offload's receipt where the item had no row. */
export async function insertOffloadedInventoryRowTx(
  tx: Pick<DbTransaction, "insert">,
  row: InventoryRowKey & { quantity: string; averageRate: string; totalValue: string }
): Promise<void> {
  await tx.insert(schema.inventory).values({ ...row, lastUpdated: new Date() });
}

/** Deletes the rows of an item that is itself being deleted. The caller proves it has no stock or history. */
export async function deleteInventoryRowsOfItemTx(
  tx: Pick<DbTransaction, "delete">,
  stockItemId: number
): Promise<void> {
  await tx.delete(schema.inventory).where(eq(schema.inventory.stockItemId, stockItemId));
}

/** The same deletion for several items, on the purge job's own connection. */
export async function deleteInventoryRowsOfItemsWithClient(
  client: Pick<PoolClient, "query">,
  stockItemIds: readonly number[]
): Promise<void> {
  await client.query("DELETE FROM inventory WHERE stock_item_id = ANY($1::int[])", [stockItemIds]);
}
