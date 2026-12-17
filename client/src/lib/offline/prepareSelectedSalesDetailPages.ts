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
import { offlineApi } from "@/lib/api/offlineEndpoints";

type Page = { page: number; limit: number; total: number; totalPages: number; truncated: false; rows: unknown[] };
type Selection = NonNullable<ReturnType<typeof loadOfflinePreparationSelections>>["salesDetail"];

function filters(selection: Selection) {
  const query = new URLSearchParams({ startDate: selection.startDate, endDate: selection.endDate });
  if (selection.locationIds.length)
    query.set("locationIds", [...selection.locationIds].sort((a, b) => a - b).join(","));
  if (selection.stockGroupIds.length)
    query.set("stockGroupIds", [...selection.stockGroupIds].sort((a, b) => a - b).join(","));
  if (selection.search) query.set("search", selection.search);
  query.sort();
  return query;
}

function normalUrl(selection: Selection, stockInPage: number, stockOutPage: number) {
  const query = filters(selection);
  query.set("limit", String(selection.pageSize));
  query.set("stockInPage", String(stockInPage));
  query.set("stockOutPage", String(stockOutPage));
  query.sort();
  return `${offlineApi.stockInSalesDetail}?${query}`;
}

function pagePath(selection: Selection) {
  const query = filters(selection);
  return `/sales-report/detail?${query}`;
}

const validPages = (pages: unknown, pageSize: number): pages is Page[] =>
  Array.isArray(pages) &&
  pages.length > 0 &&
  pages.length <= 100 &&
  pages.every(
    (page, index) =>
      page &&
      typeof page === "object" &&
      page.page === index + 1 &&
      page.limit === pageSize &&
      Number.isSafeInteger(page.total) &&
      page.total >= 0 &&
      page.totalPages === pages.length &&
      page.totalPages === Math.max(1, Math.ceil(page.total / page.limit)) &&
      page.truncated === false &&
      Array.isArray(page.rows) &&
      page.rows.length <= pageSize
  );

export async function prepareSelectedSalesDetailPages(actor: OfflineReadActor, signal?: AbortSignal) {
  const selection = loadOfflinePreparationSelections(actor)?.salesDetail;
  if (!selection?.enabled) return { state: "skipped" as const, pages: 0 };
  const transport = getOfflineBackgroundTransport();
  if (!transport) throw new Error("OFFLINE_PREP_LIVE_TRANSPORT_REQUIRED");
  const company = captureCompanyReadSnapshot();
  if (company.companyId !== actor.companyId) throw new Error("OFFLINE_PREP_SCOPE_CHANGED");
  const query = filters(selection);
  query.set("profile", "offline-pages");
  query.set("limit", String(selection.pageSize));
  query.sort();
  const response = await transport(`${offlineApi.stockInSalesDetail}?${query}`, {
    credentials: "include",
    cache: "no-store",
    redirect: "error",
    signal,
    headers: { "X-ERP-Offline-Read": "1" },
  });
  if (!response.ok) throw new Error(`OFFLINE_SALES_DETAIL_PREP_HTTP_${response.status}`);
  const value = (await response.json()) as Record<string, unknown>;
  if (
    value.basisVersion !== "offline-sales-detail-pages-v1" ||
    value.companyId !== actor.companyId ||
    value.complete !== true ||
    typeof value.revision !== "string" ||
    !/^[a-f0-9]{64}$/.test(value.revision) ||
    !validPages(value.stockInPages, selection.pageSize) ||
    !validPages(value.stockOutPages, selection.pageSize) ||
    value.stockInPages.length * value.stockOutPages.length > 100 ||
    !value.base ||
    typeof value.base !== "object"
  )
    throw new Error("OFFLINE_SALES_DETAIL_CAPTURE_INVALID");
  const publication: AtomicPageResponse[] = [];
  for (const stockIn of value.stockInPages as Page[])
    for (const stockOut of value.stockOutPages as Page[]) {
      const context = pageReadContext(
        normalUrl(selection, stockIn.page, stockOut.page),
        { signal },
        company,
        pagePath(selection)
      );
      if (!context) throw new Error("OFFLINE_SALES_DETAIL_SCOPE_INVALID");
      publication.push({
        context,
        response: new Response(JSON.stringify({ ...value.base, stockIn, stockOut, revision: value.revision }), {
          status: 200,
          headers: {
            "Content-Type": "application/json",
            "X-ERP-Offline-Read-Scope": `${actor.companyId}:${encodeURIComponent(actor.userId)}`,
            "X-ERP-Offline-Dataset-Revision": value.revision,
          },
        }),
      });
    }
  if (!(await savePageResponsesAtomically(publication)))
    throw new Error("OFFLINE_SALES_DETAIL_GENERATION_NOT_PUBLISHED");
  return { state: "complete" as const, pages: publication.length, revision: String(value.revision) };
}

export async function readPreparedSalesDetailSelection(actor: OfflineReadActor) {
  const selection = loadOfflinePreparationSelections(actor)?.salesDetail;
  if (!selection?.enabled) return null;
  const company = captureCompanyReadSnapshot();
  if (company.companyId !== actor.companyId) return null;
  const context = pageReadContext(normalUrl(selection, 1, 1), undefined, company, pagePath(selection));
  const response = context ? await readPageResponse(context) : null;
  if (!response) return null;
  const body = (await response.json()) as { revision?: string; stockIn?: Page; stockOut?: Page };
  const revision = response.headers.get("X-ERP-Offline-Dataset-Revision");
  if (!revision || body.revision !== revision || !body.stockIn || !body.stockOut) return null;
  const total = body.stockIn.totalPages * body.stockOut.totalPages;
  for (let inPage = 1; inPage <= body.stockIn.totalPages; inPage++)
    for (let outPage = 1; outPage <= body.stockOut.totalPages; outPage++) {
      const candidate = pageReadContext(normalUrl(selection, inPage, outPage), undefined, company, pagePath(selection));
      const saved = candidate ? await readPageResponse(candidate) : null;
      if (!saved || saved.headers.get("X-ERP-Offline-Dataset-Revision") !== revision) return null;
    }
  return { state: "complete" as const, pages: total, revision };
}
