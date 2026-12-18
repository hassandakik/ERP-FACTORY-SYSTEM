import type { CompanyType } from "@/contracts/sessionContracts";
import { offlineError } from "./offlineError";
import { getErrorDetails } from "@shared/errorUtils";
import { buildPacks, type OfflineReadiness, type PrepProgress } from "../offlinePrep";
import {
  getOfflineReadGrant,
  getVerifiedOfflineReadScope,
  saveVerifiedOfflineReadBatch,
  verifyOfflineReadScope,
  type OfflineReadActor,
} from "./offlineReadCache";
import { getOfflineBackgroundTransport } from "./offlineBackgroundTransport";
import { captureCompanyReadSnapshot, assertCompanyReadSnapshot } from "../companyCacheScope";
import { sanitizeOfflineSnapshotBody } from "./sanitizeOfflineSnapshot";
import { promotedPreparationScopes } from "./offlinePreparationLedger";
import {
  downloadCompleteOfflineDataset,
  createPreparationTransport,
  selectedPreparationDatasets,
  recordPreparationFailure,
} from "./offlineDatasetDownload";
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
  const datasets = selectedPreparationDatasets(companyType);
  const total = datasets.length;
  const emit = preparationProgressEmitter(results, errors, total, onProgress);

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
    const scopedTransport = createPreparationTransport(actor, company, liveTransport, signal);
    const { generation, packSummary } = await collectPreparedDatasets({
      datasets,
      actor,
      scopedTransport,
      priorGrant,
      assertActive,
      emit,
      results,
      errors,
      signal,
    });

    // A different tab can change the shared server session mid-download.
    // Revalidate the server-owned identity before promoting any cached pages.
    assertActive();
    await verifyPreparationPromotion(actor, companyId, company, liveTransport);
    const excluded = results.filter((entry) => entry.skipped).length;
    if (!completePreparationGeneration(errors, generation, excluded, total)) {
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

export type PreparationDataset = ReturnType<typeof buildPacks>[number]["datasets"][number] & { packId: string };

async function collectPreparedDatasets({
  datasets,
  actor,
  scopedTransport,
  priorGrant,
  assertActive,
  emit,
  results,
  errors,
  signal,
}: {
  datasets: PreparationDataset[];
  actor: OfflineReadActor;
  scopedTransport: typeof fetch;
  priorGrant: Awaited<ReturnType<typeof getOfflineReadGrant>>;
  assertActive: () => void;
  emit: (phase: PrepProgress["phase"], label: string) => PrepProgress;
  results: PrepProgress["results"];
  errors: string[];
  signal: AbortSignal | undefined;
}) {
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
      const record =
        parsed && typeof parsed === "object" && !Array.isArray(parsed) ? (parsed as Record<string, unknown>) : null;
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
      await recordPreparationFailure({ error, actor, priorGrant, dataset, signal, results, errors });
    }
  }

  return { generation, packSummary };
}

function preparationProgressEmitter(
  results: PrepProgress["results"],
  errors: string[],
  total: number,
  onProgress: (value: PrepProgress) => void
) {
  return (phase: PrepProgress["phase"], label: string): PrepProgress => {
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
}

async function verifyPreparationPromotion(
  actor: OfflineReadActor,
  companyId: number,
  company: ReturnType<typeof captureCompanyReadSnapshot>,
  liveTransport: ReturnType<typeof getOfflineBackgroundTransport>
) {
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
}

function completePreparationGeneration(
  errors: string[],
  generation: Array<{ url: string; body: string }>,
  excluded: number,
  total: number
) {
  return !errors.length && generation.length > 0 && generation.length + excluded === total;
}
