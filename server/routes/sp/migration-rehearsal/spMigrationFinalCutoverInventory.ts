import { indexCutoverTargets } from "./cutoverStockTargets";
import { sql } from "drizzle-orm";
import { db } from "../../../db";
import { assertNoInventoryCutoverTx } from "../../../services/accounting/perpetualInventory/cutoverRefusal";
import {
  deleteInventoryRowTx,
  insertInventoryBalanceTx,
  overwriteInventoryBalanceTx,
} from "../../../services/inventory/inventory-balance-writes/inventoryRowWrites";
import { loadStockItemMap, pn } from "./spMigrationRehearsalCommon";
import { resolveTargetLocation } from "./spMigrationCutoverReadiness";
import {
  exactInventoryValue,
  numbersDiffer,
  type VerificationIssue,
} from "../../../services/sp/migration-rehearsal/spMigrationFinalCutoverPolicy";
import { resultRows } from "../../../lib/queryResult";
import {
  loadTargetInventoryRows,
  snapshotDelta,
  type InventoryPlanEntry,
  type InventoryPlan,
} from "../../../services/sp/migration-rehearsal/spMigrationFinalCutoverInventoryHelpers";
export type {
  InventoryPlanEntry,
  InventoryPlan,
} from "../../../services/sp/migration-rehearsal/spMigrationFinalCutoverInventoryHelpers";

let legacyDeltaKeyBackfillPromise: Promise<void> | null = null;

/**
 * Data-only backfill (no DDL): stock-delta rows written before delta_key
 * existed get the key the Phase 4 writer would have given them, so the
 * (cutover_id, delta_key) idempotency index covers them. Runs once per
 * process; a no-op once no such legacy rows remain.
 */
export function backfillLegacyCutoverStockDeltaKeys(): Promise<void> {
  if (!legacyDeltaKeyBackfillPromise) {
    legacyDeltaKeyBackfillPromise = (async () => {
      await db.execute(
        sql.raw(`
        UPDATE sp_migration_cutover_stock_deltas
        SET delta_key = COALESCE(delta_key, 'source:' || source_inventory_id::text)
        WHERE delta_key IS NULL
      `)
      );
    })().catch((error) => {
      legacyDeltaKeyBackfillPromise = null;
      throw error;
    });
  }
  return legacyDeltaKeyBackfillPromise;
}

export async function buildExactInventoryPlan(sourceId: number, targetId: number): Promise<InventoryPlan> {
  await backfillLegacyCutoverStockDeltaKeys();
  const stockItemMap = await loadStockItemMap(sourceId, targetId);
  const sourceResult = await db.execute(sql`
    SELECT id, stock_item_id, location_id, quantity, average_rate, total_value
    FROM inventory
    WHERE company_id = ${sourceId}
    ORDER BY id ASC
  `);
  const sourceRows = resultRows(sourceResult);
  const blockers: VerificationIssue[] = [];
  const targetLocationBySource = new Map<number | null, number>();
  const sourceLocationsByTarget = new Map<number, Array<number | null>>();

  for (const sourceRow of sourceRows) {
    const sourceLocationId = sourceRow.location_id ? pn(sourceRow.location_id) : null;
    if (!targetLocationBySource.has(sourceLocationId)) {
      const location = await resolveTargetLocation(sourceId, targetId, sourceLocationId);
      if (!location) {
        blockers.push({
          code: "UNMAPPED_INVENTORY_LOCATION",
          message: `Source location ${sourceLocationId ?? "UNASSIGNED"} has no safe target mapping.`,
          detail: { sourceLocationId },
        });
        continue;
      }
      targetLocationBySource.set(sourceLocationId, location.targetLocationId);
      sourceLocationsByTarget.set(location.targetLocationId, [
        ...(sourceLocationsByTarget.get(location.targetLocationId) ?? []),
        sourceLocationId,
      ]);
    }
  }

  for (const [targetLocationId, sourceLocationIds] of sourceLocationsByTarget.entries()) {
    const unique = Array.from(new Set(sourceLocationIds.map((value) => value ?? -1)));
    if (unique.length > 1) {
      blockers.push({
        code: "INVENTORY_LOCATION_COLLISION",
        message: `Multiple source locations map to target location ${targetLocationId}; exact stock synchronization would merge locations.`,
        count: unique.length,
        detail: { targetLocationId, sourceLocationIds },
      });
    }
  }
  const plannedByTargetKey = new Map<string, InventoryPlanEntry>();
  const updateBlockers = () => {
    for (const sourceRow of sourceRows) {
      const sourceStockItemId = pn(sourceRow.stock_item_id);
      const targetStockItemId = stockItemMap.get(sourceStockItemId);
      const sourceLocationId = sourceRow.location_id ? pn(sourceRow.location_id) : null;
      const targetLocationId = targetLocationBySource.get(sourceLocationId);
      if (!targetStockItemId) {
        blockers.push({
          code: "UNMAPPED_INVENTORY_ITEM",
          message: `Source inventory ${sourceRow.id} has no target stock-item mapping.`,
          detail: { sourceInventoryId: pn(sourceRow.id), sourceStockItemId },
        });
        continue;
      }
      if (!targetLocationId) continue;

      const targetKey = `${targetStockItemId}:${targetLocationId}`;
      if (plannedByTargetKey.has(targetKey)) {
        blockers.push({
          code: "INVENTORY_TARGET_KEY_COLLISION",
          message: `More than one source inventory row maps to target stock item ${targetStockItemId}, location ${targetLocationId}.`,
          detail: {
            targetStockItemId,
            targetLocationId,
            sourceInventoryIds: [plannedByTargetKey.get(targetKey)?.sourceInventoryId, pn(sourceRow.id)],
          },
        });
        continue;
      }

      plannedByTargetKey.set(targetKey, {
        key: `source:${pn(sourceRow.id)}`,
        sourceInventoryId: pn(sourceRow.id),
        targetInventoryId: null,
        sourceStockItemId,
        targetStockItemId,
        sourceLocationId,
        targetLocationId,
        beforeQuantity: 0,
        beforeAverageRate: 0,
        beforeTotalValue: 0,
        afterQuantity: pn(sourceRow.quantity),
        afterAverageRate: pn(sourceRow.average_rate),
        afterTotalValue: exactInventoryValue(sourceRow.quantity, sourceRow.average_rate, sourceRow.total_value),
        createdTargetInventory: false,
        targetOnly: false,
        changed: false,
      });
    }
  };
  updateBlockers();

  const targetRows = await loadTargetInventoryRows(targetId, Array.from(new Set(Array.from(stockItemMap.values()))));
  const { targetByKey, entries } = indexCutoverTargets(targetRows, blockers, plannedByTargetKey);
  const updateEntries = () => {
    for (const [targetKey, target] of targetByKey.entries()) {
      if (plannedByTargetKey.has(targetKey)) continue;
      const beforeQuantity = pn(target.quantity);
      const beforeAverageRate = pn(target.average_rate);
      const beforeTotalValue = exactInventoryValue(target.quantity, target.average_rate, target.total_value);
      entries.push({
        key: `target-only:${pn(target.id)}`,
        sourceInventoryId: null,
        targetInventoryId: pn(target.id),
        sourceStockItemId: null,
        targetStockItemId: pn(target.stock_item_id),
        sourceLocationId: null,
        targetLocationId: pn(target.location_id),
        beforeQuantity,
        beforeAverageRate,
        beforeTotalValue,
        afterQuantity: 0,
        afterAverageRate: 0,
        afterTotalValue: 0,
        createdTargetInventory: false,
        targetOnly: true,
        changed: numbersDiffer(beforeQuantity, 0, 0.0001) || numbersDiffer(beforeTotalValue, 0, 0.01),
      });
    }
  };
  updateEntries();

  return {
    entries,
    blockers,
    sourceRows: sourceRows.length,
    targetRowsInScope: targetRows.length,
    changedRows: entries.filter((entry) => entry.changed).length,
    targetOnlyRows: entries.filter((entry) => entry.targetOnly && entry.changed).length,
  };
}

export async function synchronizeExactCutoverStock(cutoverId: number, sourceId: number, targetId: number) {
  // Wave 11: stock rewrites with no journal are refused after the cut-over.
  await assertNoInventoryCutoverTx(db, targetId, "sp-migration-stock");
  const plan = await buildExactInventoryPlan(sourceId, targetId);
  if (plan.blockers.length > 0) {
    throw new Error(
      plan.blockers
        .map((blocker) => blocker.message)
        .slice(0, 10)
        .join(" ")
    );
  }

  let updated = 0;
  let inserted = 0;
  let zeroed = 0;
  let unchanged = 0;

  await db.transaction(async (tx) => {
    for (const originalEntry of plan.entries) {
      if (!originalEntry.changed) {
        unchanged++;
        continue;
      }
      const entry = { ...originalEntry };
      const after = {
        quantity: entry.afterQuantity.toFixed(4),
        averageRate: entry.afterAverageRate.toFixed(6),
        totalValue: entry.afterTotalValue.toFixed(2),
      };
      if (!entry.targetInventoryId) {
        const insertedId = await insertInventoryBalanceTx(
          tx,
          { companyId: targetId, locationId: entry.targetLocationId, stockItemId: entry.targetStockItemId },
          after
        );
        entry.targetInventoryId = pn(insertedId);
        entry.createdTargetInventory = true;
        await snapshotDelta(tx, cutoverId, entry);
        inserted++;
        continue;
      }

      await snapshotDelta(tx, cutoverId, entry);
      await overwriteInventoryBalanceTx(tx, { id: entry.targetInventoryId, companyId: targetId }, after);
      if (entry.targetOnly) zeroed++;
      else updated++;
    }
  });

  return { updated, inserted, zeroed, unchanged, plan };
}

export async function restoreExactCutoverStock(
  cutoverId: number,
  targetId: number
): Promise<{ restored: number; deleted: number }> {
  // Wave 11: stock rewrites with no journal are refused after the cut-over.
  await assertNoInventoryCutoverTx(db, targetId, "sp-migration-stock");
  await backfillLegacyCutoverStockDeltaKeys();
  const result = await db.execute(sql`
    SELECT * FROM sp_migration_cutover_stock_deltas
    WHERE cutover_id = ${cutoverId}
    ORDER BY id DESC
  `);
  let restored = 0;
  let deleted = 0;
  await db.transaction(async (tx) => {
    for (const row of resultRows(result)) {
      if (row.created_target_inventory) {
        await deleteInventoryRowTx(tx, { id: pn(row.target_inventory_id), companyId: targetId });
        deleted++;
      } else if (row.target_inventory_id) {
        await overwriteInventoryBalanceTx(
          tx,
          { id: pn(row.target_inventory_id), companyId: targetId },
          { quantity: row.before_quantity, averageRate: row.before_average_rate, totalValue: row.before_total_value }
        );
        restored++;
      }
    }
  });
  return { restored, deleted };
}
