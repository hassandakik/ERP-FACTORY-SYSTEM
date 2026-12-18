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

type StockItemPage = {
  page: number;
  pageSize: number;
  total: number;
  totalPages: number;
  revision: string;
  data: unknown[];
};

function normalUrl(
  selection: NonNullable<ReturnType<typeof loadOfflinePreparationSelections>>["stockItems"],
  page: number
) {
  const query = new URLSearchParams({ page: String(page), pageSize: String(selection.pageSize) });
  if (selection.search) query.set("search", selection.search);
  if (selection.active !== "all") query.set("active", selection.active);
  query.sort();
  return OFFLINE_API.stockItemsPage(query);
}

export async function prepareSelectedStockItemPages(actor: OfflineReadActor, signal?: AbortSignal) {
  const selection = loadOfflinePreparationSelections(actor)?.stockItems;
  if (!selection?.enabled) return { state: "skipped" as const, pages: 0 };
  const transport = getOfflineBackgroundTransport();
  if (!transport) throw offlineError("OFFLINE_PREP_LIVE_TRANSPORT_REQUIRED");
  const company = captureCompanyReadSnapshot();
  if (company.companyId !== actor.companyId) throw offlineError("OFFLINE_PREP_SCOPE_CHANGED");
  const query = new URLSearchParams({ profile: "offline-pages", pageSize: String(selection.pageSize) });
  if (selection.search) query.set("search", selection.search);
  if (selection.active !== "all") query.set("active", selection.active);
  query.sort();
  const response = await transport(OFFLINE_API.stockItemsPage(query), {
    credentials: "include",
    cache: "no-store",
    redirect: "error",
    signal,
    headers: { "X-ERP-Offline-Read": "1" },
  });
  if (!response.ok) throw offlineError(`OFFLINE_STOCK_ITEMS_PREP_HTTP_${response.status}`);
  const value = (await response.json()) as Record<string, unknown>;
  const pages = value.pages as StockItemPage[];
  if (
    value.basisVersion !== "offline-stock-items-pages-v1" ||
    value.companyId !== actor.companyId ||
    value.complete !== true ||
    typeof value.revision !== "string" ||
    !/^[a-f0-9]{64}$/.test(value.revision) ||
    !Array.isArray(pages) ||
    pages.length < 1 ||
    pages.some(
      (item, index) =>
        item.page !== index + 1 ||
        item.pageSize !== selection.pageSize ||
        item.revision !== value.revision ||
        item.totalPages !== Math.max(1, Math.ceil(item.total / item.pageSize)) ||
        item.totalPages !== pages.length ||
        !Array.isArray(item.data)
    )
  )
    throw offlineError("OFFLINE_STOCK_ITEMS_CAPTURE_INVALID");
  const publication: AtomicPageResponse[] = [];
  for (const page of pages) {
    const context = pageReadContext(normalUrl(selection, page.page), { signal }, company, "/stock");
    if (!context) throw offlineError("OFFLINE_STOCK_ITEMS_SCOPE_INVALID");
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
    throw offlineError("OFFLINE_STOCK_ITEMS_GENERATION_NOT_PUBLISHED");
  return { state: "complete" as const, pages: pages.length, revision: String(value.revision) };
}

export async function readPreparedStockItemSelection(actor: OfflineReadActor) {
  const selection = loadOfflinePreparationSelections(actor)?.stockItems;
  if (!selection?.enabled) return null;
  const company = captureCompanyReadSnapshot();
  if (company.companyId !== actor.companyId) return null;
  const firstContext = pageReadContext(normalUrl(selection, 1), undefined, company, "/stock");
  const first = firstContext ? await readPageResponse(firstContext) : null;
  if (!first) return null;
  const firstBody = (await first.json()) as StockItemPage;
  const revision = first.headers.get("X-ERP-Offline-Dataset-Revision");
  if (!revision || firstBody.page !== 1 || firstBody.revision !== revision) return null;
  for (let page = 2; page <= firstBody.totalPages; page++) {
    const context = pageReadContext(normalUrl(selection, page), undefined, company, "/stock");
    const response = context ? await readPageResponse(context) : null;
    if (!response || response.headers.get("X-ERP-Offline-Dataset-Revision") !== revision) return null;
    const body = (await response.json()) as StockItemPage;
    if (body.page !== page || body.total !== firstBody.total || body.totalPages !== firstBody.totalPages) return null;
  }
  return { state: "complete" as const, pages: Math.max(1, firstBody.totalPages), revision };
}
