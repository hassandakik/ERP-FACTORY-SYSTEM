import { offlineFactoryPages } from "./offlineFactoryPages";
// Extracted from ./runOfflinePrep.ts
import { getErrorDetails } from "@shared/errorUtils";
import { db } from "./db";
import { ensureServiceWorker, type DatasetResult, type PrepProgress } from "./offlinePrepBuildPacks";
import type { beginOfflinePrepRun } from "./beginOfflinePrepRun";

export async function downloadOfflinePrepDatasets(
  { packs }: Pick<Extract<ReturnType<typeof beginOfflinePrepRun>, { done: false }>, "packs">,
  emit: (phase: PrepProgress["phase"], label: string) => void,
  results: DatasetResult[],
  companyId: number,
  errors: string[]
) {
  // Step 1: Service worker
  emit("sw", "Checking service worker…");
  try {
    await ensureServiceWorker();
  } catch {
    // Non-fatal
  }

  // Step 2: Download datasets
  emit("preparing", "Starting download…");

  for (const pack of packs) {
    for (const dataset of pack.datasets) {
      await downloadDataset(pack, dataset, companyId, { emit, results, errors });
    }
  }

  const pageChunks = offlineFactoryPages;
  return { pageChunks };
}

async function downloadDataset(
  pack: Parameters<typeof downloadOfflinePrepDatasets>[0]["packs"][number],
  dataset: Parameters<typeof downloadOfflinePrepDatasets>[0]["packs"][number]["datasets"][number],
  companyId: number,
  report: { emit: Parameters<typeof downloadOfflinePrepDatasets>[1]; results: DatasetResult[]; errors: string[] }
) {
  const { emit, results, errors } = report;
  emit("preparing", `Downloading ${dataset.label}…`);
  try {
    const res = await fetch(dataset.endpoint, { credentials: "include" });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);

    // Guard against HTML responses (e.g. SPA catch-all served instead of JSON)
    const ct = res.headers.get("content-type") ?? "";
    if (!ct.includes("json")) {
      // Non-fatal: some endpoints aren't relevant in factory-only mode
      results.push({ datasetId: dataset.id, label: dataset.label, packId: pack.id, success: true, count: 0 });
      return;
    }

    const raw = await res.json();

    // Offline-error marker
    if (raw?.offline || raw?.error === "Offline") {
      throw new Error("App is already offline — cannot download");
    }

    const items = dataset.extractItems(raw, companyId);

    if (dataset.tableKey && db[dataset.tableKey]) {
      // Clear existing data for this company, then bulk-insert
      await db[dataset.tableKey].where("companyId").equals(companyId).delete();
      await db[dataset.tableKey].bulkPut(items);
    } else {
      // Save as offlinePackages blob
      const existing = await db.offlinePackages.where("key").equals(`pkg_${dataset.id}_${companyId}`).first();
      const pkg = {
        key: `pkg_${dataset.id}_${companyId}`,
        entityType: dataset.id,
        companyId,
        data: JSON.stringify(items.map((e) => JSON.parse(e.data))),
        downloadedAt: Date.now(),
        expiresAt: Date.now() + 7 * 24 * 60 * 60 * 1000,
        version: (existing?.version ?? 0) + 1,
      };
      if (existing?.id) {
        await db.offlinePackages.update(existing.id, pkg);
      } else {
        await db.offlinePackages.add(pkg);
      }
    }

    results.push({
      datasetId: dataset.id,
      label: dataset.label,
      packId: pack.id,
      success: true,
      count: items.length,
    });
  } catch (e) {
    const msg = `${dataset.label}: ${getErrorDetails(e).optionalMessage ?? "Unknown error"}`;
    errors.push(msg);
    results.push({
      datasetId: dataset.id,
      label: dataset.label,
      packId: pack.id,
      success: false,
      count: 0,
      error: getErrorDetails(e).optionalMessage,
    });
  }
}
