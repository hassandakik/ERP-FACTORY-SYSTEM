// Extracted from ./maintenance.ts to keep that module under the source-size cap.
import type { PoolClient } from "pg";
import { getErrorMessage } from "../../lib/httpHandlers";
import { logger } from "../../lib/logger";
import { db, pool } from "../../db";
import { deleteInventoryRowsOfItemsWithClient } from "../inventory/inventory-balance-writes/inventoryRowWrites";
import { presentStockItemHistoryTables, stockItemHistorySqlText } from "../inventory/stockItemHistory";
import {
  auditedPurgeDelete,
  extractDatabaseErrorMetadata,
  runIsolatedPurgeUnit,
  type MixBatchReferenceCounts,
} from "./maintenancePurgeOldSoftDeletesHelpers";
import { purgeSimpleTables } from "./maintenancePurgeTables";

type MixBatchPurgeCandidate = {
  id: number;
  company_id: number;
  batch_code: string | null;
};

const MIX_BATCH_PURGE_SAVEPOINT = "soft_delete_purge_mix_batch";

function mixBatchReferenceTotal(references: MixBatchReferenceCounts): number {
  return Object.values(references).reduce((total, count) => total + Number(count || 0), 0);
}

/**
 * Mix batches carry costing and production history. Automatic retention cleanup
 * must never erase that history simply to satisfy an FK. A batch is therefore
 * permanently removed only when none of the known production/history links
 * still reference it. Unknown/schema-drifted FK blockers are caught per batch,
 * rolled back to a savepoint, logged with the batch identity, and retained.
 * Explicit Delete Forever remains the separate workflow for destructive cleanup.
 */
async function purgeOldFactoryMixBatches(client: PoolClient, cutoff: string): Promise<void> {
  const candidates = await client.query<MixBatchPurgeCandidate>(
    `SELECT id, company_id, batch_code
       FROM factory_mix_batches
      WHERE deleted_at IS NOT NULL
        AND deleted_at < $1
      ORDER BY deleted_at ASC, id ASC`,
    [cutoff]
  );

  let deletedCount = 0;
  let protectedCount = 0;
  let failedCount = 0;
  const protectedSamples: Array<{
    mixBatchId: number;
    companyId: number;
    batchCode: string | null;
    references: MixBatchReferenceCounts;
  }> = [];

  for (const candidate of candidates.rows) {
    await client.query(`SAVEPOINT ${MIX_BATCH_PURGE_SAVEPOINT}`);
    try {
      const referenceResult = await client.query<MixBatchReferenceCounts>(
        `SELECT
           (SELECT COUNT(*)::int FROM factory_mix_batch_sources WHERE mix_batch_id = $1) AS own_sources,
           (SELECT COUNT(*)::int
              FROM factory_mix_batch_sources
             WHERE source_batch_id = $1
                OR (source_type = 'BATCH' AND source_id = $1)) AS downstream_sources,
           (SELECT COUNT(*)::int FROM factory_daily_usages WHERE mix_batch_id = $1 AND company_id = $2) AS daily_usages,
           (SELECT COUNT(*)::int FROM factory_mix_batches WHERE carry_forward_from_id = $1 AND company_id = $2) AS carry_forward_children,
           (SELECT COUNT(*)::int FROM factory_pressing_batches WHERE mix_batch_id = $1 AND company_id = $2) AS pressing_batches,
           (SELECT COUNT(*)::int FROM factory_bales WHERE mix_batch_id = $1 AND company_id = $2) AS bales,
           (SELECT COUNT(*)::int FROM factory_waste_entries WHERE mix_batch_id = $1 AND company_id = $2) AS waste_entries`,
        [candidate.id, candidate.company_id]
      );

      const references = referenceResult.rows[0];
      if (!references) {
        throw new Error("mix_batch_reference_inspection_failed");
      }

      if (mixBatchReferenceTotal(references) > 0) {
        protectedCount += 1;
        if (protectedSamples.length < 20) {
          protectedSamples.push({
            mixBatchId: candidate.id,
            companyId: candidate.company_id,
            batchCode: candidate.batch_code,
            references,
          });
        }
        await client.query(`RELEASE SAVEPOINT ${MIX_BATCH_PURGE_SAVEPOINT}`);
        continue;
      }

      deletedCount += await auditedPurgeDelete(
        client,
        "factory_mix_batches",
        "t.id = $1 AND t.company_id = $2 AND t.deleted_at IS NOT NULL AND t.deleted_at < $3",
        [candidate.id, candidate.company_id, cutoff]
      );
      await client.query(`RELEASE SAVEPOINT ${MIX_BATCH_PURGE_SAVEPOINT}`);
    } catch (err: unknown) {
      await client.query(`ROLLBACK TO SAVEPOINT ${MIX_BATCH_PURGE_SAVEPOINT}`);
      await client.query(`RELEASE SAVEPOINT ${MIX_BATCH_PURGE_SAVEPOINT}`);
      failedCount += 1;
      const databaseError = extractDatabaseErrorMetadata(err);
      logger.error("[Purge] Mix batch could not be safely purged; retained it and continuing.", {
        mixBatchId: candidate.id,
        companyId: candidate.company_id,
        batchCode: candidate.batch_code,
        error: getErrorMessage(err),
        dbErrorCode: databaseError.code,
        dbConstraint: databaseError.constraint,
        dbTable: databaseError.table,
        dbColumn: databaseError.column,
        dbDetail: databaseError.detail,
      });
    }
  }

  if (deletedCount > 0) {
    logger.info(`[Purge] Permanently deleted ${deletedCount} unreferenced factory mix batch(es) older than 30 days.`);
  }
  if (protectedCount > 0) {
    logger.info(
      "[Purge] Retained soft-deleted factory mix batches because production/history references still exist.",
      {
        protectedCount,
        samples: protectedSamples,
      }
    );
  }
  if (failedCount > 0) {
    logger.warn("[Purge] Some factory mix batches were retained after isolated purge errors.", { failedCount });
  }
}

export async function purgeOldSoftDeletes(): Promise<void> {
  const client = await pool.connect();
  try {
    const cutoff = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000).toISOString();
    await client.query("BEGIN");

    // ── Stock Items (must clear FK children first) ──────────────────────────
    await runIsolatedPurgeUnit(client, "stock_items", async () => {
      // Wave 11: a deleted item that still holds stock (any quantity or value at
      // any location) is kept: purging it would drop that stock value from the
      // sub-ledger with no journal. Wave 15 (M9): so is an item with any stock
      // history (document lines, stock movements, shortage layers, valuation
      // records): the purge used to delete its document lines, so the documents
      // that moved it (a merged item's in particular) could no longer be
      // reversed or replayed exactly. Both are reported for review instead.
      const history = stockItemHistorySqlText(await presentStockItemHistoryTables(db), "si.id");
      const oldStockItems = await client.query<{ id: number }>(
        `SELECT si.id FROM stock_items si
          WHERE si.deleted_at IS NOT NULL AND si.deleted_at < $1
            AND NOT EXISTS (${history})`,
        [cutoff]
      );
      const retained = await client.query<{ count: number }>(
        `SELECT COUNT(*)::int AS count FROM stock_items si
          WHERE si.deleted_at IS NOT NULL AND si.deleted_at < $1
            AND EXISTS (${history})`,
        [cutoff]
      );
      if (Number(retained.rows[0]?.count ?? 0) > 0) {
        logger.warn("[Purge] Deleted stock items that still hold stock or stock history were retained.", {
          retained: Number(retained.rows[0]?.count ?? 0),
        });
      }
      if (oldStockItems.rows.length === 0) return;

      // No history: only the item's own empty stock rows, aliases and prices remain.
      const ids = oldStockItems.rows.map((r) => r.id);
      const placeholders = ids.map((_, i) => `$${i + 1}`).join(",");
      await deleteInventoryRowsOfItemsWithClient(client, ids);
      await client.query(`DELETE FROM stock_item_code_aliases           WHERE stock_item_id IN (${placeholders})`, ids);
      await client.query(`DELETE FROM stock_item_location_prices        WHERE stock_item_id IN (${placeholders})`, ids);
      await auditedPurgeDelete(client, "stock_items", `t.id IN (${placeholders})`, ids);
      logger.info(`[Purge] Permanently deleted ${ids.length} stock item(s) older than 30 days.`);
    });

    // Mix batches are not a simple purge target: their sources/usages are historical
    // factory records and must not be silently deleted by the automatic scheduler.
    await purgeOldFactoryMixBatches(client, cutoff);

    // ── Other soft-delete tables ─────────────────────────────────────────────
    await purgeSimpleTables(client, cutoff);

    await client.query("COMMIT");
    logger.info("[Purge] 30-day soft-delete purge complete.");
  } catch (err: unknown) {
    await client.query("ROLLBACK").catch(() => {
      // ROLLBACK fails only if the connection is gone; the original error is logged below.
    });
    logger.error("[Purge] Fatal error during soft-delete purge (transaction rolled back):", {
      error: getErrorMessage(err),
    });
    throw err;
  } finally {
    client.release();
  }
}
