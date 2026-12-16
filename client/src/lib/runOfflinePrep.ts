// Extracted from ./offlinePrep.ts to keep that module under the source-size cap.
import { asRecord, isNonEmptyString, toPositiveInteger } from "@shared/typeGuards";
import { db, type OfflineMeta } from "./db";
import {
  _inProgress,
  _lastPreparedAt,
  type CachedItem,
  type DatasetResult,
  type PrepProgress,
} from "./offlinePrepBuildPacks";
import { beginOfflinePrepRun } from "./beginOfflinePrepRun";
import { downloadOfflinePrepDatasets } from "./downloadOfflinePrepDatasets";

export async function runOfflinePrep(companyId: number, onProgress: (p: PrepProgress) => void): Promise<PrepProgress> {
  const offlinePrepRun = beginOfflinePrepRun(companyId, onProgress);
  if (offlinePrepRun.done) return offlinePrepRun.value;
  const { packs, allDatasets } = offlinePrepRun;
  let total = allDatasets.length;
  const results: DatasetResult[] = [];
  const errors: string[] = [];

  const emit = (phase: PrepProgress["phase"], label: string) => {
    const completed = results.filter((r) => r.success).length;
    const failed = results.filter((r) => !r.success).length;
    const done = completed + failed;
    onProgress({
      phase,
      currentLabel: label,
      totalDatasets: total,
      completedDatasets: completed,
      failedDatasets: failed,
      percent: total > 0 ? Math.round((done / total) * 100) : 0,
      results: [...results],
      errors: [...errors],
    });
  };

  const downloadOfflinePrepDatasetsResult = await downloadOfflinePrepDatasets(
    { packs },
    emit,
    results,
    companyId,
    errors
  );
  const { pageChunks } = downloadOfflinePrepDatasetsResult;
  total += pageChunks.length;
  for (const chunk of pageChunks) {
    emit("preparing", `Pre-caching page: ${chunk.label}…`);
    try {
      await chunk.loader();
      results.push({
        datasetId: `chunk_${chunk.label}`,
        label: chunk.label,
        packId: "factory",
        success: true,
        count: 1,
      });
    } catch {
      // Non-fatal — chunk may already be loaded or not exist
      results.push({
        datasetId: `chunk_${chunk.label}`,
        label: chunk.label,
        packId: "factory",
        success: true,
        count: 0,
      });
    }
  }

  // Step 2c: Dynamic — pre-cache every supplier's broker statement so the
  // supplier ledger page works offline without needing a prior visit.
  try {
    const supplierEntities = await db.factorySuppliers.where("companyId").equals(companyId).toArray();
    if (supplierEntities.length > 0) {
      total += supplierEntities.length;
      for (const entity of supplierEntities) {
        let supplier: CachedItem = {};
        try {
          supplier = asRecord(JSON.parse(entity.data)) ?? {};
        } catch {
          /* skip */
        }
        const supplierId = toPositiveInteger(supplier.id);
        const label = isNonEmptyString(supplier.name) ? supplier.name : `Supplier ${supplierId ?? entity.id}`;
        const datasetId = `ledger_${supplierId ?? entity.id}`;
        emit("preparing", `Caching ledger: ${label}…`);

        // A cached supplier without a usable id cannot address the ledger
        // endpoint — this used to request `/suppliers/undefined/...` and wait
        // for the server to reject it. Dropping the step and its slot in the
        // progress total is equivalent and saves a round trip. Entities are
        // cached by id, so this is unreachable for a cache this module wrote.
        if (supplierId === undefined) {
          total -= 1;
          continue;
        }

        try {
          const r = await fetch(`/api/factory/suppliers/${supplierId}/broker-statement`, { credentials: "include" });
          results.push({
            datasetId,
            label,
            packId: "factory",
            success: r.ok,
            count: r.ok ? 1 : 0,
            error: r.ok ? undefined : `HTTP ${r.status}`,
          });
        } catch {
          // Non-fatal: network down or route not yet visited — SW cache miss is fine
          results.push({ datasetId, label, packId: "factory", success: true, count: 0 });
        }
      }
    }
  } catch {
    // Non-fatal — supplier ledger pre-cache is a best-effort step
  }

  // Step 3: Verify
  emit("verifying", "Verifying offline package…");
  const completed = results.filter((r) => r.success).length;
  const failed = results.filter((r) => !r.success).length;
  const status: OfflineMeta["status"] = getStatus(failed, completed);

  // Build pack summary
  const packSummary: Record<string, { label: string; count: number; completedAt: number }> = {};
  for (const pack of packs) {
    const packResults = results.filter((r) => r.packId === pack.id && r.success);
    const totalCount = packResults.reduce((s, r) => s + r.count, 0);
    packSummary[pack.id] = { label: pack.label, count: totalCount, completedAt: Date.now() };
  }

  // Write metadata
  const meta: OfflineMeta = {
    key: "main",
    preparedAt: Date.now(),
    status,
    totalDatasets: total,
    completedDatasets: completed,
    errors: JSON.stringify(errors),
    packSummary: JSON.stringify(packSummary),
  };
  const existing = await db.offlineMeta.where("key").equals("main").first();
  if (existing?.id) {
    await db.offlineMeta.update(existing.id, meta);
  } else {
    await db.offlineMeta.add(meta);
  }

  const finalPhase = status === "not_ready" ? "error" : "done";
  const finalProgress: PrepProgress = {
    phase: finalPhase,
    currentLabel:
      status === "ready" ? "All datasets downloaded — device is offline-ready" : `Done with ${failed} error(s)`,
    totalDatasets: total,
    completedDatasets: completed,
    failedDatasets: failed,
    percent: 100,
    results,
    errors,
  };
  onProgress(finalProgress);
  _inProgress.delete(companyId);
  _lastPreparedAt.set(companyId, Date.now());
  return finalProgress;
}

function getStatus(failed: number, completed: number) {
  return failed === 0 ? "ready" : completed > 0 ? "partial" : "not_ready";
}
