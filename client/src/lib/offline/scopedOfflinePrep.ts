import type { CompanyType } from "@/contracts/sessionContracts";
import { offlineError } from "./offlineError";
import { getErrorDetails } from "@shared/errorUtils";
import { buildPacks, type OfflineReadiness, type PrepProgress } from "../offlinePrep";
import {
    getOfflineReadGrant,
    getVerifiedOfflineReadScope,
    saveVerifiedOfflineReadBatch,
    verifyOfflineReadScope,
    wipeColdStartAccess,
    type OfflineReadActor,
} from "./offlineReadCache";
import { offlineReadKey } from "./offlineReadPolicy";
import { getOfflineBackgroundTransport } from "./offlineBackgroundTransport";
import { captureCompanyReadSnapshot, assertCompanyReadSnapshot } from "../companyCacheScope";
import { db } from "../db";
import { sanitizeOfflineSnapshotBody } from "./sanitizeOfflineSnapshot";
import { promotedPreparationScopes } from "./offlinePreparationLedger";
import { selectOfflinePrepPacks, downloadCompleteOfflineDataset } from "./offlineDatasetDownload";
export { selectOfflinePrepPacks, downloadCompleteOfflineDataset } from "./offlineDatasetDownload";
const activePreparations = new Set<number>();

function emptyReadiness(): OfflineReadiness {
  return {
    ready: false,
    partial: false,
    preparedAt: null,
    completedDatasets: 0,
    totalDatasets: 0,
    errors: [],
    packSummary: {},
  };
}

export async function getScopedOfflineReadiness(actor: OfflineReadActor): Promise<OfflineReadiness> {
  try {
    const grant = await getOfflineReadGrant(actor);
    if (!grant || grant.expiresAt <= Date.now()) return emptyReadiness();
    return {
      ready: grant.status === "ready",
      partial: grant.status === "partial",
      preparedAt: grant.preparedAt,
      completedDatasets: grant.completed,
      totalDatasets: grant.total,
      errors: JSON.parse(grant.errors) as string[],
      packSummary: grant.packSummary ? JSON.parse(grant.packSummary) : {},
    };
  } catch {
    return emptyReadiness();
  }
}

/**
 * Promotes only a complete generation; a failed download cannot overwrite a
 * previously verified, still-valid snapshot. No cached auth/session responses.
 */
export async function runScopedOfflinePrep(
  companyId: number,
  onProgress: (value: PrepProgress) => void,
  companyType: CompanyType,
  vaultPassphrase?: string,
  signal?: AbortSignal
): Promise<PrepProgress> {
  if (activePreparations.has(companyId)) throw offlineError("OFFLINE_PREP_ALREADY_RUNNING");
  activePreparations.add(companyId);
  const results: PrepProgress["results"] = [];
  const errors: string[] = [];
  const allowedPacks = new Set(selectOfflinePrepPacks(companyType));
  const datasets = buildPacks()
    .filter((pack) => allowedPacks.has(pack.id))
    .flatMap((pack) =>
      pack.datasets
        .filter((dataset) => dataset.id !== "user" && dataset.id !== "companies")
        .map((dataset) => ({ ...dataset, packId: pack.id }))
    );
  const total = datasets.length;
  const emit = (phase: PrepProgress["phase"], label: string): PrepProgress => {
    const complete = results.filter((entry) => entry.success).length;
    const skipped = results.filter((entry) => entry.skipped).length;
    const failed = results.length - complete - skipped;
    const current: PrepProgress = {
      phase,
      currentLabel: label,
      totalDatasets: total,
      completedDatasets: complete,
      failedDatasets: failed,
      skippedDatasets: skipped,
      percent: Math.round((100 * results.length) / Math.max(1, total)),
      results: [...results],
      errors: [...errors],
    };
    onProgress(current);
    return current;
  };

  try {
    const assertActive = () => {
      if (signal?.aborted) throw offlineError("OFFLINE_PREP_CANCELLED");
    };
    if (datasets.length === 0) throw offlineError("OFFLINE_PREP_COMPANY_TYPE_UNSUPPORTED");
    assertActive();
    emit("preparing", "OFFLINE_PREP_AUTH_CHECK");
    const actor = await verifyOfflineReadScope(companyId);
    if (!actor) throw offlineError("OFFLINE_PREP_AUTH_REQUIRED");
    const priorGrant = await getOfflineReadGrant(actor);
    const company = captureCompanyReadSnapshot();
    const liveTransport = getOfflineBackgroundTransport();
    const expectedScope = `${actor.companyId}:${encodeURIComponent(actor.userId)}`;
    const scopedTransport: typeof fetch = liveTransport
      ? async (url, init) => {
          assertCompanyReadSnapshot(company);
          const current = getVerifiedOfflineReadScope();
          if (
            company.companyId !== actor.companyId ||
            current?.userId !== actor.userId ||
            current.companyId !== actor.companyId
          ) {
            throw offlineError("OFFLINE_PREP_SCOPE_CHANGED");
          }
          const response = await liveTransport(url, {
            ...init,
            method: "GET",
            credentials: "include",
            cache: "no-store",
            redirect: "error",
            signal: signal ?? init?.signal,
            headers: { "X-ERP-Offline-Core-Read": "1" },
          });
          assertCompanyReadSnapshot(company);
          if (!response.ok) return response;
          if (response.headers.get("X-ERP-Offline-Core-Scope") !== expectedScope) {
            void response.body?.cancel().catch(() => undefined);
            throw offlineError("OFFLINE_PREP_SCOPE_CHANGED");
          }
          return response;
        }
      : fetch;
    const generation: Array<{ url: string; body: string }> = [];
    const packSummary: Record<string, { label: string; count: number; completedAt: number }> = {};
    for (const dataset of datasets) {
      assertActive();
      const url = dataset.endpoint;
      emit("preparing", dataset.label);
      try {
        const body = sanitizeOfflineSnapshotBody(url, await downloadCompleteOfflineDataset(url, scopedTransport));
        // The response must have the expected business wrapper. The offline
        // GET path replays this exact response, not legacy CachedEntity tables.
        const parsed: unknown = JSON.parse(body);
        const record = getRecord(parsed);
        const count = Array.isArray(parsed) ? parsed.length : Array.isArray(record?.data) ? record.data.length : 1;
        generation.push({ url, body });
        const pack = packSummary[dataset.packId] ?? { label: dataset.packId, count: 0, completedAt: Date.now() };
        pack.count += count;
        packSummary[dataset.packId] = pack;
        results.push({
          datasetId: dataset.id,
          label: dataset.label,
          packId: dataset.packId,
          success: true,
          count,
          scope: url,
          state: "complete",
        });
      } catch (error) {
        const reason = getErrorDetails(error).optionalMessage ?? "OFFLINE_PREP_FAILED";
        if (signal?.aborted || reason === "OFFLINE_PREP_CANCELLED") throw offlineError("OFFLINE_PREP_CANCELLED");
        // Restricted roles may prepare the subset the live server actually
        // authorizes. A refusal of a previously prepared dataset is different:
        // invalidate the old grant and require a fresh preparation.
        if (
          reason === "OFFLINE_PREP_HTTP_401" ||
          (reason === "OFFLINE_PREP_HTTP_403" &&
            priorGrant &&
            (await db.offlineReadSnapshots.get(offlineReadKey(actor.companyId, actor.userId, url))))
        ) {
          await wipeColdStartAccess(actor.userId, actor.companyId);
          throw offlineError("OFFLINE_PREP_ACCESS_CHANGED");
        }
        if (reason === "OFFLINE_PREP_HTTP_403" && dataset.packId !== "shared") {
          results.push({
            datasetId: dataset.id,
            label: dataset.label,
            packId: dataset.packId,
            success: false,
            skipped: true,
            count: 0,
            error: "Not authorized for this account",
            scope: url,
            state: "skipped",
          });
          continue;
        }
        errors.push(`${dataset.id}: ${reason}`);
        results.push({
          datasetId: dataset.id,
          label: dataset.label,
          packId: dataset.packId,
          success: false,
          count: 0,
          error: reason,
          scope: url,
          state: "failed",
        });
      }
    }

    // A different tab can change the shared server session mid-download.
    // Revalidate the server-owned identity before promoting any cached pages.
    assertActive();
    if (liveTransport) assertCompanyReadSnapshot(company);
    const finalActor = await verifyOfflineReadScope(companyId);
    if (liveTransport) assertCompanyReadSnapshot(company);
    if (!finalActor || finalActor.userId !== actor.userId) {
      throw offlineError("OFFLINE_PREP_SCOPE_CHANGED");
    }
    const verified = getVerifiedOfflineReadScope();
    if (!verified || verified.companyId !== companyId || verified.userId !== actor.userId) {
      throw offlineError("OFFLINE_PREP_SCOPE_CHANGED");
    }
    const excluded = results.filter((entry) => entry.skipped).length;
    if (errors.length || generation.length === 0 || generation.length + excluded !== total) {
      return emit("error", "OFFLINE_PREP_INCOMPLETE");
    }

    emit("verifying", "OFFLINE_PREP_VERIFYING");
    assertActive();
    await saveVerifiedOfflineReadBatch(
      {
        ...actor,
        snapshots: generation,
        total: generation.length,
        packSummary,
        preparationScopes: promotedPreparationScopes(results),
      },
      vaultPassphrase
    );
    return emit("done", "OFFLINE_PREP_READY");
  } catch (error) {
    const reason = getErrorDetails(error).optionalMessage ?? "OFFLINE_PREP_FAILED";
    if (reason === "OFFLINE_PREP_CANCELLED" || signal?.aborted) {
      errors.push("OFFLINE_PREP_CANCELLED");
      return emit("cancelled", "OFFLINE_PREP_CANCELLED");
    }
    errors.push(reason);
    return emit("error", "OFFLINE_PREP_FAILED");
  } finally {
    activePreparations.delete(companyId);
  }
}

function getRecord(parsed: unknown) {
  return parsed && typeof parsed === "object" && !Array.isArray(parsed) ? (parsed as Record<string, unknown>) : null;
}
