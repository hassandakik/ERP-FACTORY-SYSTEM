/**
 * The named `inventory` balance operations that are not stock movements.
 *
 * Every write of the `inventory` table goes through the inventory service:
 * a movement (a receipt or an issue) through adjustInventory or
 * receiveInventoryAtValue (server/inventoryHelper.ts), an exact reversal
 * through reverseInventoryByExactValue, and the three operations below, which
 * change a row without moving units:
 *
 *   - setInventoryValuationTx: overwrite a row (cost-price import, a location
 *     stock edit, a container re-pricing), recording the before and after
 *     state in inventory_valuation_overrides where the overwrite has no other
 *     evidence.
 *   - mergeInventoryItemRowsTx: re-key one stock item's rows onto another
 *     (stock-item merge), conserving quantity and value per location.
 *   - restoreInventoryRowsTx: put two items' rows back to a recorded snapshot
 *     (stock-item unmerge).
 *
 * Rows are locked in id order, so two operations over the same rows cannot
 * deadlock on each other (backend-perf audit BP-21).
 * tests/direct-ledger-stock-writers.test.ts keeps every other module from
 * writing the table.
 */
import { and, asc, eq, inArray, sql } from "drizzle-orm";
import * as schema from "@shared/schema";
import type { DbTransaction } from "../../../db";
import {
  addInventoryValues,
  divideInventoryValues,
  inventoryMoney,
  inventoryQuantity,
  inventoryUnitCost,
} from "../../../lib/inventoryMath";
import { HttpError } from "../../../lib/httpError";
import { assertOverrideRecordable, recordInventoryValuationOverride } from "./recordInventoryValuationOverride";

type InventoryRow = typeof schema.inventory.$inferSelect;

/** Locks every row of `stockItemIds` in the company, in id order. */
export async function lockItemInventoryRowsTx(
  tx: DbTransaction,
  companyId: number,
  stockItemIds: readonly number[]
): Promise<InventoryRow[]> {
  if (stockItemIds.length === 0) return [];
  return tx
    .select()
    .from(schema.inventory)
    .where(and(eq(schema.inventory.companyId, companyId), inArray(schema.inventory.stockItemId, [...stockItemIds])))
    .orderBy(asc(schema.inventory.id))
    .for("update");
}

export interface SetInventoryValuationInput {
  companyId: number;
  locationId: number;
  stockItemId: number;
  /** The row as the caller read it under lock; undefined when there is none. */
  before?: { id: number; quantity: string; averageRate: string; totalValue: string };
  /** Omitted: the row keeps its quantity. */
  quantity?: string;
  averageRate: string;
  totalValue: string;
  /**
   * inventory_valuation_overrides.source_type: the overwrite is recorded there
   * as an exact before/after reset that the historical cost replay crosses.
   * Omitted by callers whose overwrite the replay reads from their own
   * documents (a container re-pricing follows its offload lines and stock-in
   * journal).
   */
  overrideSourceType?: string;
  /** With no `before`: refuse (409) when the row was created since, instead of overwriting it. */
  refuseIfCreated?: boolean;
}

const NO_BALANCE = { quantity: "0", averageRate: "0", totalValue: "0" };

/**
 * Overwrites one row's valuation (and quantity, when given), inserting the row
 * when there is none. The caller holds the row lock and passes the row it read.
 */
export async function setInventoryValuationTx(tx: DbTransaction, input: SetInventoryValuationInput): Promise<void> {
  const { companyId, locationId, stockItemId, before, averageRate, totalValue } = input;
  const held = before ?? NO_BALANCE;
  const quantity = input.quantity ?? held.quantity;
  const change = {
    before: { quantity: held.quantity, averageRate: held.averageRate, totalValue: held.totalValue },
    after: { quantity, averageRate, totalValue },
  };
  if (input.overrideSourceType) assertOverrideRecordable(change);
  if (before) {
    await tx
      .update(schema.inventory)
      .set({
        ...(input.quantity === undefined ? {} : { quantity }),
        averageRate,
        totalValue,
        lastUpdated: new Date(),
      })
      .where(eq(schema.inventory.id, before.id));
  } else {
    await insertInventoryRowTx(tx, { companyId, locationId, stockItemId, ...change.after }, input.refuseIfCreated);
  }
  if (!input.overrideSourceType) return;
  await recordInventoryValuationOverride(tx, {
    companyId,
    locationId,
    stockItemId,
    inventoryId: before?.id,
    sourceType: input.overrideSourceType,
    ...change,
  });
}

/** Inserts the row; one that exists by now is overwritten only when allowed, and never another company's. */
async function insertInventoryRowTx(
  tx: DbTransaction,
  row: InventorySnapshotRow & { companyId: number },
  refuseIfCreated = false
): Promise<void> {
  const insert = tx.insert(schema.inventory).values(row);
  const target = [schema.inventory.locationId, schema.inventory.stockItemId];
  const { quantity, averageRate, totalValue } = row;
  const written = await (
    refuseIfCreated
      ? insert.onConflictDoNothing({ target })
      : insert.onConflictDoUpdate({
          target,
          set: { quantity, averageRate, totalValue, lastUpdated: new Date() },
          setWhere: eq(schema.inventory.companyId, row.companyId),
        })
  ).returning({ id: schema.inventory.id });
  if (written.length === 0) throw HttpError.coded(409, "INVENTORY_BALANCE_CHANGED");
}

/** Change valuation on a locked company-owned row without changing quantity or adding separate evidence. */
export async function updateLockedInventoryValueTx(
  tx: DbTransaction,
  input: { companyId: number; rowId: number; totalValue: string; averageRate: string }
): Promise<boolean> {
  const [updated] = await tx
    .update(schema.inventory)
    .set({ totalValue: input.totalValue, averageRate: input.averageRate, lastUpdated: sql`clock_timestamp()` })
    .where(and(eq(schema.inventory.id, input.rowId), eq(schema.inventory.companyId, input.companyId)))
    .returning({ id: schema.inventory.id });
  return Boolean(updated);
}

/**
 * Stock-item merge: every row of `duplicateId` moves to `keptId`. Where the
 * kept item has no row at that location the row is re-keyed; where it has one
 * the two are summed (quantity, value, value / quantity as the average) and the
 * duplicate's row is deleted. Both items' rows are locked in id order first.
 * Returns the locked rows as they were before the merge; the merge log
 * (stock_item_merge_logs) keeps the before/after snapshot as its evidence.
 */
export async function mergeInventoryItemRowsTx(
  tx: DbTransaction,
  input: { companyId: number; keptId: number; duplicateId: number }
): Promise<InventoryRow[]> {
  const { companyId, keptId, duplicateId } = input;
  const rows = await lockItemInventoryRowsTx(tx, companyId, [keptId, duplicateId]);
  const keptByLocation = new Map(rows.filter((r) => r.stockItemId === keptId).map((r) => [r.locationId, r]));

  for (const dupRow of rows.filter((r) => r.stockItemId === duplicateId)) {
    const keptRow = keptByLocation.get(dupRow.locationId);
    if (!keptRow) {
      await tx
        .update(schema.inventory)
        .set({ stockItemId: keptId, lastUpdated: new Date() })
        .where(eq(schema.inventory.id, dupRow.id));
      continue;
    }
    const combinedQty = addInventoryValues(keptRow.quantity, dupRow.quantity);
    const combinedValue = addInventoryValues(keptRow.totalValue, dupRow.totalValue);
    await tx
      .update(schema.inventory)
      .set({
        quantity: inventoryQuantity(combinedQty),
        totalValue: inventoryMoney(combinedValue),
        averageRate: inventoryUnitCost(divideInventoryValues(combinedValue, combinedQty)),
        lastUpdated: new Date(),
      })
      .where(eq(schema.inventory.id, keptRow.id));
    await tx.delete(schema.inventory).where(eq(schema.inventory.id, dupRow.id));
  }
  return rows;
}

export interface InventorySnapshotRow {
  stockItemId: number;
  locationId: number;
  quantity: string;
  averageRate: string;
  totalValue: string;
}

/**
 * Stock-item unmerge: the rows of `stockItemIds` at the snapshot's locations
 * are replaced by the snapshot rows, exactly. The current rows are locked in id
 * order first.
 */
export async function restoreInventoryRowsTx(
  tx: DbTransaction,
  input: { companyId: number; stockItemIds: readonly number[]; snapshot: readonly InventorySnapshotRow[] }
): Promise<void> {
  const { companyId, snapshot } = input;
  const locations = new Set(snapshot.map((row) => row.locationId));
  if (locations.size === 0) return;
  const current = (await lockItemInventoryRowsTx(tx, companyId, input.stockItemIds)).filter((row) =>
    locations.has(row.locationId)
  );
  if (current.length > 0) {
    await tx.delete(schema.inventory).where(
      inArray(
        schema.inventory.id,
        current.map((row) => row.id)
      )
    );
  }
  for (const entry of snapshot) {
    await tx.insert(schema.inventory).values({
      companyId,
      stockItemId: entry.stockItemId,
      locationId: entry.locationId,
      quantity: entry.quantity,
      averageRate: entry.averageRate,
      totalValue: entry.totalValue,
      lastUpdated: new Date(),
    });
  }
}
