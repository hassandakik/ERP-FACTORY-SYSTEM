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
import { panelsText } from "@/i18n/catalog/panels";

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
    emit("preparing", panelsText("panels.preCachingPage", { label: chunk.label }));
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

  await cacheSupplierLedgers();

  // Step 3: Verify
  emit("verifying", panelsText("panels.verifyingOfflinePackage"));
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
      status === "ready"
        ? panelsText("panels.allDatasetsDownloadedDevice")
        : panelsText("panels.doneWithErrorS", { failed }),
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

  // Keep progress in sync with the supplier ledgers discovered after download.
  async function cacheSupplierLedgers() {
    total = await saveSupplierLedgers(companyId, total, emit, results);
  }
}

async function saveSupplierLedgers(
  companyId: number,
  total: number,
  emit: (phase: PrepProgress["phase"], label: string) => void,
  results: DatasetResult[]
) {
  try {
    const supplierEntities = await db.factorySuppliers.where("companyId").equals(companyId).toArray();
    if (supplierEntities.length > 0) {
      total += supplierEntities.length;
      for (const entity of supplierEntities) {
        const { supplierId, label, datasetId } = supplierLedgerIdentity(entity);
        emit("preparing", panelsText("panels.cachingLedger", { label }));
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
  return total;
}

function supplierLedgerIdentity(entity: { id: string | number; data: string }) {
  let supplier: CachedItem = {};
  try {
    supplier = asRecord(JSON.parse(entity.data)) ?? {};
  } catch {
    /* skip */
  }
  const supplierId = toPositiveInteger(supplier.id);
  const label = isNonEmptyString(supplier.name)
    ? supplier.name
    : panelsText("panels.supplier2", { supplierId: supplierId ?? entity.id });
  const datasetId = `ledger_${supplierId ?? entity.id}`;
  return { supplierId, label, datasetId };
}

function getStatus(failed: number, completed: number) {
  return failed === 0 ? "ready" : completed > 0 ? "partial" : "not_ready";
}
