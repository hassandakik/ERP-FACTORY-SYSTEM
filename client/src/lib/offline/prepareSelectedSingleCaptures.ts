import { captureCompanyReadSnapshot } from "../companyCacheScope";
import { getOfflineBackgroundTransport } from "./offlineBackgroundTransport";
import {
  discardPageResponse,
  pageReadContext,
  readPageResponse,
  savePageResponsesAtomically,
  type AtomicPageResponse,
} from "./offlinePageSnapshots";
import { loadOfflinePreparationSelections } from "./offlinePreparationSelections";
import type { OfflineReadActor } from "./offlineReadCacheFindColdStartTicket";
import { derivedResponse, prepareOpeningStock } from "./offlineOpeningPreparation";
import { assertCompleteCapture } from "./offlineSingleCaptureChecks";
import { specs, type Spec } from "./offlineSingleCaptureSpecs";
import { offlineApi } from "@/lib/api/offlineEndpoints";

function publishedBody(value: unknown, spec: Spec): unknown {
  const record = value as Record<string, unknown>;
  if (spec.shape === "stockQueryPage")
    return {
      data: record.data,
      page: record.page,
      pageSize: record.pageSize,
      total: record.total,
      totalPages: record.totalPages,
    };
  if (spec.shape === "offloadSearch") return record.rows;
  if (spec.shape === "locationStockMovements") return record.data;
  if (spec.shape === "ledgerMonthly" || spec.shape === "ledgerPeriod") return record.data;
  if (spec.shape === "posDaybook") return record.rows;
  return value;
}

export async function prepareSelectedSingleCaptures(actor: OfflineReadActor, signal?: AbortSignal) {
  const transport = getOfflineBackgroundTransport();
  if (!transport) throw new Error("OFFLINE_PREP_LIVE_TRANSPORT_REQUIRED");
  const company = captureCompanyReadSnapshot();
  if (company.companyId !== actor.companyId) throw new Error("OFFLINE_PREP_SCOPE_CHANGED");
  const ready: string[] = [];
  if (await prepareOpeningStock(actor, signal, company)) ready.push("openingStock");
  for (const group of specs(actor)) {
    const publication: AtomicPageResponse[] = [];
    for (const spec of group) {
      const context = pageReadContext(spec.url, { signal }, company, spec.page);
      if (!context) throw new Error("OFFLINE_SINGLE_CAPTURE_SCOPE_INVALID");
      const response = await transport(spec.sourceUrl ?? spec.url, {
        credentials: "include",
        cache: "no-store",
        redirect: "error",
        signal,
        headers: { "X-ERP-Offline-Read": "1" },
      });
      if (!response.ok) {
        if (response.status === 401 || response.status === 403) await discardPageResponse(context, true);
        throw new Error(`OFFLINE_${spec.key.toUpperCase()}_PREP_HTTP_${response.status}`);
      }
      const body = await response.clone().json();
      assertCompleteCapture(body, spec, response, actor.companyId);
      publication.push({
        context,
        response: spec.sourceUrl ? derivedResponse(publishedBody(body, spec), response) : response,
      });
      ready.push(spec.key);
    }
    if (!(await savePageResponsesAtomically(publication))) throw new Error("OFFLINE_SINGLE_CAPTURE_NOT_PUBLISHED");
  }
  return { state: "complete" as const, ready };
}

export async function readPreparedSingleCaptures(actor: OfflineReadActor) {
  const company = captureCompanyReadSnapshot();
  if (company.companyId !== actor.companyId) return [];
  const ready: string[] = [];
  const openingSelection = loadOfflinePreparationSelections(actor)?.singleCapture.openingStockLocationIds;
  if (openingSelection !== null && openingSelection !== undefined) {
    const context = pageReadContext(offlineApi.openingStockSummary, undefined, company, "/opening-stock");
    const response = context ? await readPageResponse(context) : null;
    if (response) {
      try {
        const value = (await response.json()) as Record<string, unknown>;
        const groups = value.stockGroups as Array<Record<string, unknown>>;
        const scope = value.offlineScope as Record<string, unknown>;
        if (Array.isArray(groups) && scope?.basisVersion === "opening-stock-atomic-v1") {
          let complete = true;
          for (const group of groups) {
            const id = Number(group.id);
            const detailContext = pageReadContext(
              `${offlineApi.openingStockSummary}/${id}/items`,
              undefined,
              company,
              `/opening-stock/${id}`
            );
            const detail = detailContext ? await readPageResponse(detailContext) : null;
            if (!detail) {
              complete = false;
              break;
            }
            const detailBody = (await detail.json()) as Record<string, unknown>;
            const detailScope = detailBody.offlineScope as Record<string, unknown>;
            if (detailScope?.revision !== scope.revision) {
              complete = false;
              break;
            }
          }
          if (complete) ready.push("openingStock");
        }
      } catch {
        /* fail closed */
      }
    }
  }
  for (const group of specs(actor))
    for (const spec of group) {
      const context = pageReadContext(spec.url, undefined, company, spec.page);
      if (context && (await readPageResponse(context))) ready.push(spec.key);
    }
  return ready;
}
