import type { CompanyType } from "@/contracts/sessionContracts";
import { offlineError } from "./offlineError";
import { getErrorDetails } from "@shared/errorUtils";
import { buildPacks, type PrepProgress } from "../offlinePrepBuildPacks";
import {
  getOfflineReadGrant,
  getVerifiedOfflineReadScope,
  wipeColdStartAccess,
  type OfflineReadActor,
} from "./offlineReadCache";
import { mergeOfflinePages, normalizeOfflineReadUrl, readPaginationPlan, offlineReadKey } from "./offlineReadPolicy";
import { getOfflineBackgroundTransport } from "./offlineBackgroundTransport";
import { captureCompanyReadSnapshot, assertCompanyReadSnapshot } from "../companyCacheScope";
import { db } from "../db";
import type { PreparationDataset } from "./scopedOfflinePrep";
import { panelsText } from "@/i18n/catalog/panels";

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
    const next = await getPage(datasetPageUrl(url, page, plan));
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

export function createPreparationTransport(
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

export function selectedPreparationDatasets(companyType: CompanyType) {
  const allowedPacks = new Set(selectOfflinePrepPacks(companyType));
  return buildPacks()
    .filter((pack) => allowedPacks.has(pack.id))
    .flatMap((pack) =>
      pack.datasets
        .filter((dataset) => dataset.id !== "user" && dataset.id !== "companies")
        .map((dataset) => ({ ...dataset, packId: pack.id }))
    );
}

export async function recordPreparationFailure({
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
      error: panelsText("panels.notAuthorizedForThis"),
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

function datasetPageUrl(url: string, page: number, plan: ReturnType<typeof readPaginationPlan>) {
  const separator = url.includes("?") ? "&" : "?";
  const paging =
    plan.field === "data" ? `page=${page}&pageSize=${plan.pageSize}` : `page=${page}&limit=${plan.pageSize}`;
  return `${url}${separator}${paging}`;
}
