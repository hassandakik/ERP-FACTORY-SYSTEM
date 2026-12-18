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
import { mergeOfflinePages, normalizeOfflineReadUrl, readPaginationPlan, offlineReadKey } from "./offlineReadPolicy";
import { getOfflineBackgroundTransport } from "./offlineBackgroundTransport";
import { captureCompanyReadSnapshot, assertCompanyReadSnapshot } from "../companyCacheScope";
import { db } from "../db";
import { sanitizeOfflineSnapshotBody } from "./sanitizeOfflineSnapshot";
import { promotedPreparationScopes } from "./offlinePreparationLedger";

const activePreparations = new Set<number>();

export function selectOfflinePrepPacks(companyType: CompanyType): string[] {
  switch (companyType) {
    case "erp":
      return ["shared", "erp"];
    case "factory":
    case "factory_v2":
      return ["shared", "erp", "factory"];
    case "retail":
      return ["shared", "pos"];
    case "properties":
      return ["shared"];
    default:
      return [];
  }
}

/** Download every page, or refuse to promote an incomplete snapshot. */
export async function downloadCompleteOfflineDataset(url: string, transport: typeof fetch = fetch): Promise<string> {
  if (normalizeOfflineReadUrl(url) !== url) throw offlineError("OFFLINE_PREP_URL_UNSUPPORTED");
  const getPage = async (pageUrl: string): Promise<{ payload: unknown; headers: Headers }> => {
    const result = await transport(pageUrl, { credentials: "include", cache: "no-store" });
    if (!result.ok) {
      void result.body?.cancel().catch(() => undefined);
      throw offlineError(`OFFLINE_PREP_HTTP_${result.status}`);
    }
    if (result.headers.has("X-ERP-Offline-Snapshot") || result.redirected) {
      throw offlineError("OFFLINE_PREP_NOT_CONNECTED");
    }
    if (!(result.headers.get("content-type") ?? "").includes("json")) {
      throw offlineError("OFFLINE_PREP_EXPECTED_JSON");
    }
    const payload: unknown = await result.json();
    if (payload && typeof payload === "object" && "offline" in payload && payload.offline === true) {
      throw offlineError("OFFLINE_PREP_NOT_CONNECTED");
    }
    return { payload, headers: result.headers };
  };

  const first = await getPage(url);
  const plan = readPaginationPlan(first.payload, first.headers);
  const revision = first.headers.get("X-ERP-Offline-Dataset-Revision")?.trim() ?? "";
  if (plan.totalPages > 1 && !revision) throw offlineError("OFFLINE_PAGINATION_REVISION_REQUIRED");
  const pages: unknown[] = [first.payload];
  for (let page = 2; page <= plan.totalPages; page++) {
    const separator = url.includes("?") ? "&" : "?";
    const paging =
      plan.field === "data" ? `page=${page}&pageSize=${plan.pageSize}` : `page=${page}&limit=${plan.pageSize}`;
    const next = await getPage(`${url}${separator}${paging}`);
    const nextPlan = readPaginationPlan(next.payload, next.headers);
    if (next.headers.get("X-ERP-Offline-Dataset-Revision")?.trim() !== revision) {
      throw offlineError("OFFLINE_PAGINATION_REVISION_CHANGED");
    }
    if (nextPlan.totalPages !== plan.totalPages || nextPlan.total !== plan.total || nextPlan.field !== plan.field)
      throw offlineError("OFFLINE_PAGINATION_CHANGED");
    pages.push(next.payload);
  }
  const complete = mergeOfflinePages(pages, plan);
  return JSON.stringify(complete);
}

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

function createPreparationTransport(
  actor: OfflineReadActor,
  company: ReturnType<typeof captureCompanyReadSnapshot>,
  liveTransport: ReturnType<typeof getOfflineBackgroundTransport>,
  signal: AbortSignal | undefined
): typeof fetch {
  const expectedScope = `${actor.companyId}:${encodeURIComponent(actor.userId)}`;
  return liveTransport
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
}

type PreparationDataset = ReturnType<typeof buildPacks>[number]["datasets"][number] & { packId: string };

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

function selectedPreparationDatasets(companyType: CompanyType) {
  const allowedPacks = new Set(selectOfflinePrepPacks(companyType));
  return buildPacks()
    .filter((pack) => allowedPacks.has(pack.id))
    .flatMap((pack) =>
      pack.datasets
        .filter((dataset) => dataset.id !== "user" && dataset.id !== "companies")
        .map((dataset) => ({ ...dataset, packId: pack.id }))
    );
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

async function recordPreparationFailure({
  error,
  actor,
  priorGrant,
  dataset,
  signal,
  results,
  errors,
}: {
  error: unknown;
  actor: OfflineReadActor;
  priorGrant: Awaited<ReturnType<typeof getOfflineReadGrant>>;
  dataset: PreparationDataset;
  signal: AbortSignal | undefined;
  results: PrepProgress["results"];
  errors: string[];
}) {
  const url = dataset.endpoint;
  const reason = getErrorDetails(error).optionalMessage ?? "OFFLINE_PREP_FAILED";
  if (signal?.aborted || reason === "OFFLINE_PREP_CANCELLED") throw offlineError("OFFLINE_PREP_CANCELLED");
  // Restricted roles may prepare the subset the live server actually
  // authorizes. A refusal of a previously prepared dataset is different:
  // invalidate the old grant and require a fresh preparation.
  if (await lostPreparationAccess(reason, priorGrant, actor, url)) {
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
    return;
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

async function lostPreparationAccess(
  reason: string,
  priorGrant: Awaited<ReturnType<typeof getOfflineReadGrant>>,
  actor: OfflineReadActor,
  url: string
) {
  return (
    reason === "OFFLINE_PREP_HTTP_401" ||
    (reason === "OFFLINE_PREP_HTTP_403" &&
      priorGrant &&
      (await db.offlineReadSnapshots.get(offlineReadKey(actor.companyId, actor.userId, url))))
  );
}

function completePreparationGeneration(
  errors: string[],
  generation: Array<{ url: string; body: string }>,
  excluded: number,
  total: number
) {
  return !errors.length && generation.length > 0 && generation.length + excluded === total;
}
