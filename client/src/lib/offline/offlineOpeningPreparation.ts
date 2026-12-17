import { captureCompanyReadSnapshot } from "../companyCacheScope";
import { getOfflineBackgroundTransport } from "./offlineBackgroundTransport";
import {
  discardPageResponse,
  pageReadContext,
  savePageResponsesAtomically,
  type AtomicPageResponse,
} from "./offlinePageSnapshots";
import { loadOfflinePreparationSelections } from "./offlinePreparationSelections";
import type { OfflineReadActor } from "./offlineReadCacheFindColdStartTicket";
import { openingStockCapture } from "./offlineOpeningCaptureChecks";
import { offlineApi } from "@/lib/api/offlineEndpoints";

export function derivedResponse(body: unknown, source: Response): Response {
  const headers = new Headers({ "Content-Type": "application/json" });
  const scope = source.headers.get("X-ERP-Offline-Read-Scope");
  if (scope) headers.set("X-ERP-Offline-Read-Scope", scope);
  return new Response(JSON.stringify(body), { status: 200, headers });
}

/** The opening-stock source read for the selected locations (all locations when none is selected). */
function openingSourceUrl(selectedLocationIds: number[]): string {
  const query = new URLSearchParams();
  if (selectedLocationIds.length) query.set("locationIds", selectedLocationIds.join(","));
  return `${offlineApi.offlineOpeningStock}${query.size ? `?${query}` : ""}`;
}

type OpeningCapture = ReturnType<typeof openingStockCapture>;

/** One saved item read per stock group, all from the same capture. */
function groupItemResponses(
  capture: OpeningCapture,
  offlineScope: object,
  source: Response,
  signal: AbortSignal | undefined,
  company: ReturnType<typeof captureCompanyReadSnapshot>
): AtomicPageResponse[] {
  return capture.groups.map((group) => {
    const url = `${offlineApi.openingStockSummary}/${group.id}/items`;
    const context = pageReadContext(url, { signal }, company, `/opening-stock/${group.id}`);
    if (!context) throw new Error("OFFLINE_OPENING_STOCK_SCOPE_INVALID");
    return {
      context,
      response: derivedResponse(
        {
          stockGroup: { id: group.id, code: group.code, name: group.name },
          items: group.items.map((item) => ({
            id: item.id,
            code: item.code,
            name: item.name,
            uom: item.uom,
            opening: item.opening,
            closing: item.closing,
          })),
          offlineScope,
        },
        source
      ),
    };
  });
}

export async function prepareOpeningStock(
  actor: OfflineReadActor,
  signal: AbortSignal | undefined,
  company: ReturnType<typeof captureCompanyReadSnapshot>
) {
  const selected = loadOfflinePreparationSelections(actor)?.singleCapture.openingStockLocationIds;
  if (selected === null || selected === undefined) return false;
  const selectedLocationIds = [...selected].sort((a, b) => a - b);
  const sourceUrl = openingSourceUrl(selectedLocationIds);
  const transport = getOfflineBackgroundTransport();
  if (!transport) throw new Error("OFFLINE_PREP_LIVE_TRANSPORT_REQUIRED");
  const summaryContext = pageReadContext(offlineApi.openingStockSummary, { signal }, company, "/opening-stock");
  if (!summaryContext) throw new Error("OFFLINE_OPENING_STOCK_SCOPE_INVALID");
  const source = await transport(sourceUrl, {
    credentials: "include",
    cache: "no-store",
    redirect: "error",
    signal,
    headers: { "X-ERP-Offline-Read": "1" },
  });
  if (!source.ok) {
    if (source.status === 401 || source.status === 403) await discardPageResponse(summaryContext, true);
    throw new Error(`OFFLINE_OPENING_STOCK_PREP_HTTP_${source.status}`);
  }
  const capture = openingStockCapture(await source.json(), actor, selectedLocationIds);
  const offlineScope = {
    basisVersion: capture.basisVersion,
    companyId: capture.companyId,
    locationIds: capture.locationIds,
    capturedAt: capture.capturedAt,
    revision: capture.revision,
    complete: true,
  };
  const publication: AtomicPageResponse[] = [
    {
      context: summaryContext,
      response: derivedResponse(
        {
          stockGroups: capture.groups.map(({ items: _items, ...group }) => group),
          grandTotal: capture.grandTotal,
          filters: { locationId: null },
          offlineScope,
        },
        source
      ),
    },
  ];
  publication.push(...groupItemResponses(capture, offlineScope, source, signal, company));
  if (!(await savePageResponsesAtomically(publication))) throw new Error("OFFLINE_OPENING_STOCK_NOT_PUBLISHED");
  return true;
}
