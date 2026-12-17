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

type OpeningStockQuantity = { quantity: number };
type OpeningStockItem = {
  id: number;
  code: string;
  name: string;
  uom: string;
  opening: OpeningStockQuantity;
  closing: OpeningStockQuantity;
};
type OpeningStockGroup = {
  id: number;
  code: string;
  name: string;
  itemCount: number;
  opening: OpeningStockQuantity;
  closing: OpeningStockQuantity;
  items: OpeningStockItem[];
};

function openingStockCapture(value: unknown, actor: OfflineReadActor, selectedLocationIds: number[]) {
  const record = value as Record<string, unknown>;
  const groups = record?.groups as OpeningStockGroup[] | undefined;
  const locationIds = record?.locationIds as number[] | undefined;
  const quantity = (candidate: unknown) => {
    const row = candidate as Record<string, unknown> | null;
    return !!row && typeof row.quantity === "number" && Number.isFinite(row.quantity);
  };
  const item = (candidate: unknown) => {
    const row = candidate as OpeningStockItem;
    return (
      !!row &&
      Number.isSafeInteger(row.id) &&
      row.id > 0 &&
      typeof row.code === "string" &&
      typeof row.name === "string" &&
      typeof row.uom === "string" &&
      quantity(row.opening) &&
      quantity(row.closing)
    );
  };
  const quantityValue = (candidate: unknown) => Number((candidate as OpeningStockQuantity | null)?.quantity);
  const sameQuantity = (left: number, right: number) =>
    Number.isFinite(left) &&
    Number.isFinite(right) &&
    Math.abs(left - right) <= 1e-9 * Math.max(1, Math.abs(left), Math.abs(right));
  const totalItems = Array.isArray(groups)
    ? groups.reduce((sum, group) => sum + (Array.isArray(group.items) ? group.items.length : 0), 0)
    : -1;
  const itemIds = Array.isArray(groups)
    ? groups.flatMap((group) => (Array.isArray(group.items) ? group.items.map((row) => row.id) : []))
    : [];
  const grandTotal = record?.grandTotal as
    { opening?: OpeningStockQuantity; closing?: OpeningStockQuantity } | undefined;
  const groupOpeningTotal = Array.isArray(groups)
    ? groups.reduce((sum, group) => sum + quantityValue(group.opening), 0)
    : NaN;
  const groupClosingTotal = Array.isArray(groups)
    ? groups.reduce((sum, group) => sum + quantityValue(group.closing), 0)
    : NaN;
  if (
    !record ||
    record.basisVersion !== "opening-stock-atomic-v1" ||
    record.companyId !== actor.companyId ||
    record.complete !== true ||
    typeof record.capturedAt !== "string" ||
    !Number.isFinite(Date.parse(record.capturedAt)) ||
    typeof record.revision !== "string" ||
    !record.revision ||
    !Array.isArray(locationIds) ||
    !locationIds.length ||
    locationIds.length > 100 ||
    locationIds.some((id) => !Number.isSafeInteger(id) || id <= 0) ||
    new Set(locationIds).size !== locationIds.length ||
    (selectedLocationIds.length > 0 && JSON.stringify(locationIds) !== JSON.stringify(selectedLocationIds)) ||
    !Array.isArray(groups) ||
    groups.length > 250 ||
    record.totalGroups !== groups.length ||
    record.totalItems !== totalItems ||
    totalItems > 5_000 ||
    groups.some(
      (group) =>
        !group ||
        !Number.isSafeInteger(group.id) ||
        group.id <= 0 ||
        typeof group.code !== "string" ||
        typeof group.name !== "string" ||
        !Number.isSafeInteger(group.itemCount) ||
        group.itemCount !== group.items?.length ||
        !quantity(group.opening) ||
        !quantity(group.closing) ||
        !Array.isArray(group.items) ||
        !group.items.every(item) ||
        !sameQuantity(
          quantityValue(group.opening),
          group.items.reduce((sum, row) => sum + quantityValue(row.opening), 0)
        ) ||
        !sameQuantity(
          quantityValue(group.closing),
          group.items.reduce((sum, row) => sum + quantityValue(row.closing), 0)
        )
    ) ||
    new Set(groups.map((group) => group.id)).size !== groups.length ||
    new Set(itemIds).size !== itemIds.length ||
    !grandTotal ||
    !quantity(grandTotal.opening) ||
    !quantity(grandTotal.closing) ||
    !sameQuantity(quantityValue(grandTotal.opening), groupOpeningTotal) ||
    !sameQuantity(quantityValue(grandTotal.closing), groupClosingTotal)
  )
    throw new Error("OFFLINE_OPENING_STOCK_CAPTURE_INVALID");
  // Every field below was just checked; extra fields of the response are kept as they were.
  const checked: {
    basisVersion: string;
    companyId: number;
    locationIds: number[];
    capturedAt: string;
    revision: string;
    complete: true;
    totalGroups: number;
    totalItems: number;
    grandTotal: { opening: OpeningStockQuantity; closing: OpeningStockQuantity };
    groups: OpeningStockGroup[];
  } = {
    basisVersion: "opening-stock-atomic-v1",
    companyId: actor.companyId,
    locationIds,
    capturedAt: String(record.capturedAt),
    revision: String(record.revision),
    complete: true,
    totalGroups: groups.length,
    totalItems,
    grandTotal: {
      opening: grandTotal.opening as OpeningStockQuantity,
      closing: grandTotal.closing as OpeningStockQuantity,
    },
    groups,
  };
  return { ...record, ...checked };
}

export function derivedResponse(body: unknown, source: Response): Response {
  const headers = new Headers({ "Content-Type": "application/json" });
  const scope = source.headers.get("X-ERP-Offline-Read-Scope");
  if (scope) headers.set("X-ERP-Offline-Read-Scope", scope);
  return new Response(JSON.stringify(body), { status: 200, headers });
}

export async function prepareOpeningStock(
  actor: OfflineReadActor,
  signal: AbortSignal | undefined,
  company: ReturnType<typeof captureCompanyReadSnapshot>
) {
  const selected = loadOfflinePreparationSelections(actor)?.singleCapture.openingStockLocationIds;
  if (selected === null || selected === undefined) return false;
  const selectedLocationIds = [...selected].sort((a, b) => a - b);
  const query = new URLSearchParams();
  if (selectedLocationIds.length) query.set("locationIds", selectedLocationIds.join(","));
  const sourceUrl = `/api/offline-reports/opening-stock${query.size ? `?${query}` : ""}`;
  const transport = getOfflineBackgroundTransport();
  if (!transport) throw new Error("OFFLINE_PREP_LIVE_TRANSPORT_REQUIRED");
  const summaryContext = pageReadContext("/api/reports/opening-stock-summary", { signal }, company, "/opening-stock");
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
  for (const group of capture.groups) {
    const url = `/api/reports/opening-stock-summary/${group.id}/items`;
    const context = pageReadContext(url, { signal }, company, `/opening-stock/${group.id}`);
    if (!context) throw new Error("OFFLINE_OPENING_STOCK_SCOPE_INVALID");
    publication.push({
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
    });
  }
  if (!(await savePageResponsesAtomically(publication))) throw new Error("OFFLINE_OPENING_STOCK_NOT_PUBLISHED");
  return true;
}
