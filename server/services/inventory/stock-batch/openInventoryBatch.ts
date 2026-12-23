/** Locks the stock rows a document moves and starts its inventory batch. */
import { asc } from "drizzle-orm";

import { inventory, inventoryNegativeLayers } from "@shared/schema";
import type { DbTransaction } from "../../../db";
import { lockInventoryRows } from "../../../storage/inventoryRowLock";
import { InventoryBatch, type BatchLayer, type BatchRow } from "./inventoryBatch";
import {
  sortedStockRowKeys,
  statementChunks,
  stockRowKey,
  stockRowKeyCondition,
  type StockRowKey,
} from "./stockRowKeys";

/**
 * Locks the rows a document moves and their shortage layers.
 *
 * With `createMissing`, a row that does not exist is claimed with an empty
 * placeholder, so a concurrent document creating the same row waits and costs
 * its movement on ours; every key passed must then be adjusted before flush().
 */
export async function openInventoryBatchTx(
  tx: DbTransaction,
  { companyId, keys, createMissing }: { companyId: number; keys: Iterable<StockRowKey>; createMissing: boolean }
): Promise<InventoryBatch> {
  const ordered = sortedStockRowKeys(keys);
  const rows = new Map<string, BatchRow>();
  const hold = (locked: Awaited<ReturnType<typeof lockInventoryRows>>) => {
    for (const [key, row] of locked) rows.set(key, { ...row, existed: true, moved: false });
  };
  hold(await lockInventoryRows(tx, ordered));

  const missing = ordered.filter((key) => !rows.has(stockRowKey(key.locationId, key.stockItemId)));
  if (createMissing && missing.length > 0) {
    for (const placeholder of await insertPlaceholderRows(tx, companyId, missing)) {
      rows.set(stockRowKey(placeholder.locationId, placeholder.stockItemId), {
        id: placeholder.id,
        quantity: "0",
        average_rate: "0",
        total_value: "0",
        existed: false,
        moved: false,
      });
    }
    // Another document created the row first; it has committed, so its balance is now ours to lock.
    hold(
      await lockInventoryRows(
        tx,
        missing.filter((key) => !rows.has(stockRowKey(key.locationId, key.stockItemId)))
      )
    );
  }
  return new InventoryBatch(tx, companyId, rows, await lockNegativeLayers(tx, ordered));
}

async function insertPlaceholderRows(tx: DbTransaction, companyId: number, keys: readonly StockRowKey[]) {
  const created = [];
  for (const chunk of statementChunks(keys)) {
    const inserted = await tx
      .insert(inventory)
      .values(chunk.map(({ locationId, stockItemId }) => ({ companyId, locationId, stockItemId })))
      .onConflictDoNothing({ target: [inventory.locationId, inventory.stockItemId] })
      .returning({ id: inventory.id, locationId: inventory.locationId, stockItemId: inventory.stockItemId });
    created.push(...inserted);
  }
  return created;
}

async function lockNegativeLayers(tx: DbTransaction, keys: readonly StockRowKey[]): Promise<Map<string, BatchLayer[]>> {
  const layers = new Map<string, BatchLayer[]>();
  if (keys.length === 0) return layers;
  const stored = await tx
    .select({
      id: inventoryNegativeLayers.id,
      companyId: inventoryNegativeLayers.companyId,
      locationId: inventoryNegativeLayers.locationId,
      stockItemId: inventoryNegativeLayers.stockItemId,
      qty: inventoryNegativeLayers.qty,
      provisional_rate: inventoryNegativeLayers.provisionalRate,
    })
    .from(inventoryNegativeLayers)
    .where(stockRowKeyCondition(inventoryNegativeLayers.locationId, inventoryNegativeLayers.stockItemId, keys))
    .orderBy(asc(inventoryNegativeLayers.id))
    .for("update");
  for (const layer of stored) {
    const key = stockRowKey(layer.locationId, layer.stockItemId);
    layers.set(key, [...(layers.get(key) ?? []), { ...layer, changed: false, removed: false }]);
  }
  return layers;
}
