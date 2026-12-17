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

type DaybookPage = {
  page: number;
  limit: number;
  total: number;
  totalPages: number;
  revision: string;
  items: unknown[];
};

function normalUrl(
  selection: NonNullable<ReturnType<typeof loadOfflinePreparationSelections>>["daybook"],
  page: number
) {
  const query = new URLSearchParams({
    profile: "page",
    page: String(page),
    pageSize: String(selection.pageSize),
    startDate: selection.startDate,
    endDate: selection.endDate,
    sort: selection.sort,
    sortOrder: selection.sort,
  });
  if (selection.hideHistoricalOtw) query.set("hideHistoricalOtw", "1");
  query.sort();
  return OFFLINE_API.daybookPage(query);
}

export async function prepareSelectedDaybookPages(actor: OfflineReadActor, signal?: AbortSignal) {
  const selection = loadOfflinePreparationSelections(actor)?.daybook;
  if (!selection?.enabled) return { state: "skipped" as const, pages: 0 };
  const transport = getOfflineBackgroundTransport();
  if (!transport) throw offlineError("OFFLINE_PREP_LIVE_TRANSPORT_REQUIRED");
  const company = captureCompanyReadSnapshot();
  if (company.companyId !== actor.companyId) throw offlineError("OFFLINE_PREP_SCOPE_CHANGED");
  const query = new URLSearchParams({
    profile: "offline-pages",
    pageSize: String(selection.pageSize),
    startDate: selection.startDate,
    endDate: selection.endDate,
    sort: selection.sort,
    sortOrder: selection.sort,
  });
  if (selection.hideHistoricalOtw) query.set("hideHistoricalOtw", "1");
  query.sort();
  const response = await transport(OFFLINE_API.daybookPage(query), {
    credentials: "include",
    cache: "no-store",
    redirect: "error",
    signal,
    headers: { "X-ERP-Offline-Read": "1" },
  });
  if (!response.ok) throw offlineError(`OFFLINE_DAYBOOK_PREP_HTTP_${response.status}`);
  const value = (await response.json()) as Record<string, unknown>;
  const pages = value.pages as DaybookPage[];
  if (
    value.basisVersion !== "offline-daybook-pages-v1" ||
    value.companyId !== actor.companyId ||
    value.complete !== true ||
    typeof value.revision !== "string" ||
    !Array.isArray(pages) ||
    pages.length < 1 ||
    pages.some(
      (page, index) =>
        page.page !== index + 1 ||
        page.limit !== selection.pageSize ||
        page.revision !== value.revision ||
        page.totalPages !== Math.ceil(page.total / page.limit) ||
        page.totalPages !== (page.total === 0 ? 0 : pages.length) ||
        !Array.isArray(page.items)
    )
  )
    throw offlineError("OFFLINE_DAYBOOK_CAPTURE_INVALID");
  const publication: AtomicPageResponse[] = [];
  for (const page of pages) {
    const url = normalUrl(selection, page.page);
    const context = pageReadContext(url, { signal }, company, "/daybook");
    if (!context) throw offlineError("OFFLINE_DAYBOOK_SCOPE_INVALID");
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
  if (!(await savePageResponsesAtomically(publication))) throw offlineError("OFFLINE_DAYBOOK_GENERATION_NOT_PUBLISHED");
  return { state: "complete" as const, pages: pages.length, revision: String(value.revision) };
}

export async function readPreparedDaybookSelection(actor: OfflineReadActor) {
  const selection = loadOfflinePreparationSelections(actor)?.daybook;
  if (!selection?.enabled) return null;
  const company = captureCompanyReadSnapshot();
  if (company.companyId !== actor.companyId) return null;
  const firstContext = pageReadContext(normalUrl(selection, 1), undefined, company, "/daybook");
  const first = firstContext ? await readPageResponse(firstContext) : null;
  if (!first) return null;
  const firstBody = (await first.json()) as DaybookPage;
  const revision = first.headers.get("X-ERP-Offline-Dataset-Revision");
  if (!revision || firstBody.page !== 1 || firstBody.revision !== revision) return null;
  for (let page = 2; page <= firstBody.totalPages; page++) {
    const context = pageReadContext(normalUrl(selection, page), undefined, company, "/daybook");
    const response = context ? await readPageResponse(context) : null;
    if (!response || response.headers.get("X-ERP-Offline-Dataset-Revision") !== revision) return null;
    const body = (await response.json()) as DaybookPage;
    if (body.page !== page || body.total !== firstBody.total || body.totalPages !== firstBody.totalPages) return null;
  }
  return { state: "complete" as const, pages: Math.max(1, firstBody.totalPages), revision };
}
