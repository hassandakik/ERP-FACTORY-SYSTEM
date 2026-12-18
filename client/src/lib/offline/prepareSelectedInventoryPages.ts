import { captureCompanyReadSnapshot } from "../companyCacheScope";
import { getOfflineBackgroundTransport } from "./offlineBackgroundTransport";
import {
  pageReadContext,
  readPageResponse,
  savePageResponsesAtomically,
  type AtomicPageResponse,
} from "./offlinePageSnapshots";
import { loadOfflinePreparationSelections } from "./offlinePreparationSelections";
import type { OfflineReadActor } from "./offlineReadCacheFindColdStartTicket";
import { OFFLINE_API } from "@/lib/api/offlineEndpoints";
import { offlineError } from "./offlineError";

type InventoryPage = {
  page: number;
  pageSize: number;
  total: number;
  totalPages: number;
  revision: string;
  data: unknown[];
};

export async function prepareSelectedInventoryPages(actor: OfflineReadActor, signal?: AbortSignal) {
  const selection = loadOfflinePreparationSelections(actor)?.inventory;
  if (!selection?.enabled) return { state: "skipped" as const, pages: 0 };
  const transport = getOfflineBackgroundTransport();
  if (!transport) throw offlineError("OFFLINE_PREP_LIVE_TRANSPORT_REQUIRED");
  const company = captureCompanyReadSnapshot();
  if (company.companyId !== actor.companyId) throw offlineError("OFFLINE_PREP_SCOPE_CHANGED");
  const query = new URLSearchParams({ pageSize: String(selection.pageSize) });
  if (selection.locationId !== null) query.set("locationId", String(selection.locationId));
  query.sort();
  const response = await transport(OFFLINE_API.inventoryPagesSource(query), {
    credentials: "include",
    cache: "no-store",
    redirect: "error",
    signal,
    headers: { "X-ERP-Offline-Read": "1" },
  });
  if (!response.ok) throw offlineError(`OFFLINE_PREP_HTTP_${response.status}`);
  const value = (await response.json()) as Record<string, unknown>;
  const pages = value.pages as InventoryPage[];
  if (
    value.basisVersion !== "offline-inventory-pages-v1" ||
    value.companyId !== actor.companyId ||
    value.complete !== true ||
    !Array.isArray(pages) ||
    pages.some((page, index) => page.page !== index + 1 || page.revision !== value.revision)
  )
    throw offlineError("OFFLINE_INVENTORY_CAPTURE_INVALID");
  const publication: AtomicPageResponse[] = [];
  for (const page of pages) {
    const normal = new URLSearchParams({ page: String(page.page), pageSize: String(page.pageSize) });
    if (selection.locationId !== null) normal.set("locationId", String(selection.locationId));
    normal.sort();
    const url = OFFLINE_API.inventoryPage(normal);
    const context = pageReadContext(url, { signal }, company, "/inventory");
    if (!context) throw offlineError("OFFLINE_INVENTORY_SCOPE_INVALID");
    publication.push({
      context,
      response: new Response(JSON.stringify(page), {
        status: 200,
        headers: {
          "Content-Type": "application/json",
          "X-ERP-Offline-Read-Scope": `${actor.companyId}:${encodeURIComponent(actor.userId)}`,
          "X-ERP-Offline-Dataset-Revision": page.revision,
        },
      }),
    });
  }
  if (!(await savePageResponsesAtomically(publication)))
    throw offlineError("OFFLINE_INVENTORY_GENERATION_NOT_PUBLISHED");
  return { state: "complete" as const, pages: pages.length, revision: String(value.revision) };
}

export async function readPreparedInventorySelection(actor: OfflineReadActor) {
  const selection = loadOfflinePreparationSelections(actor)?.inventory;
  if (!selection?.enabled) return null;
  const company = captureCompanyReadSnapshot();
  if (company.companyId !== actor.companyId) return null;
  const pageUrl = (page: number) => {
    const query = new URLSearchParams({ page: String(page), pageSize: String(selection.pageSize) });
    if (selection.locationId !== null) query.set("locationId", String(selection.locationId));
    query.sort();
    return OFFLINE_API.inventoryPage(query);
  };
  const firstContext = pageReadContext(pageUrl(1), undefined, company, "/inventory");
  if (!firstContext) return null;
  const first = await readPageResponse(firstContext);
  if (!first) return null;
  const firstBody = (await first.json()) as InventoryPage;
  const revision = first.headers.get("X-ERP-Offline-Dataset-Revision");
  if (!revision || firstBody.page !== 1 || firstBody.revision !== revision) return null;
  for (let page = 2; page <= firstBody.totalPages; page++) {
    const context = pageReadContext(pageUrl(page), undefined, company, "/inventory");
    const response = context ? await readPageResponse(context) : null;
    if (!response || response.headers.get("X-ERP-Offline-Dataset-Revision") !== revision) return null;
    const body = (await response.json()) as InventoryPage;
    if (body.page !== page || body.total !== firstBody.total || body.totalPages !== firstBody.totalPages) return null;
  }
  return { state: "complete" as const, pages: Math.max(1, firstBody.totalPages), revision };
}
