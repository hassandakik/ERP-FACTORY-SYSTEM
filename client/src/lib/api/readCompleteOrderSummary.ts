/** The order summary endpoints return legacy arrays with X-Total-Count, X-Page and
 * X-Page-Size. Do not apply local facets until every page is accounted for.
 * A partial/changed snapshot keeps all received rows visible and disables filters.
 */
import { captureCompanyReadSnapshot, assertCompanyReadSnapshot } from "@/lib/companyCacheScope";

export interface CompleteOrderList<T> {
  rows: T[];
  complete: boolean;
}

type PageReader = (url: string, signal?: AbortSignal) => Promise<Response>;

/** Pages of a list (250 rows each server-side) beyond which a list is never treated as complete. */
const MAX_PAGES = 100;

/**
 * Reads the whole chain; when it is inconsistent (the list changed between
 * pages) reads it once more from page 1. A list that changes during both reads,
 * or is longer than MAX_PAGES pages, is returned incomplete: every received row
 * stays visible and no facets are offered.
 */
export async function readCompleteOrderSummary<T extends { id: number }>(
  url: string,
  signal?: AbortSignal,
  read: PageReader = (path, abort) => fetch(path, { credentials: "include", signal: abort, cache: "no-store" })
): Promise<CompleteOrderList<T>> {
  const first = await readOrderSummaryChain<T>(url, signal, read);
  if (first.complete || first.reachedCeiling) return { rows: first.rows, complete: first.complete };
  const second = await readOrderSummaryChain<T>(url, signal, read);
  return { rows: second.rows, complete: second.complete };
}

async function readOrderSummaryChain<T extends { id: number }>(
  url: string,
  signal: AbortSignal | undefined,
  read: PageReader
): Promise<CompleteOrderList<T> & { reachedCeiling?: boolean }> {
  const scope = captureCompanyReadSnapshot();
  assertCompanyReadSnapshot(scope);
  const rows: T[] = [];
  const seen = new Set<number>();
  let expectedTotal: number | null = null;
  let expectedPageSize: number | null = null;
  const numberHeader = (response: Response, name: string) => {
    const raw = response.headers.get(name);
    if (raw === null || !/^\d+$/.test(raw)) return null;
    const parsed = Number(raw);
    return Number.isSafeInteger(parsed) ? parsed : null;
  };
  for (let page = 1; page <= MAX_PAGES; page++) {
    if (signal?.aborted) throw new DOMException("Request aborted", "AbortError");
    const pageUrl = buildPageUrl(page, url);
    assertCompanyReadSnapshot(scope);
    const response = await read(pageUrl, signal);
    assertCompanyReadSnapshot(scope);
    if (!response.ok) throw new Error("Failed to load order summary");
    const items: unknown = await response.json();
    assertCompanyReadSnapshot(scope);
    if (!Array.isArray(items) || items.some((item) => !Number.isSafeInteger(item?.id)))
      throw new Error("Invalid order summary");
    const before = rows.length;
    for (const item of items as T[]) {
      if (!seen.has(item.id)) {
        rows.push(item);
        seen.add(item.id);
      }
    }
    const total = numberHeader(response, "X-Total-Count");
    const size = numberHeader(response, "X-Page-Size");
    const actualPage = numberHeader(response, "X-Page");
    if (
      total === null ||
      size === null ||
      size <= 0 ||
      actualPage !== page ||
      (expectedTotal !== null && total !== expectedTotal) ||
      (expectedPageSize !== null && size !== expectedPageSize) ||
      rows.length - before !== items.length ||
      rows.length > total
    ) {
      return { rows, complete: false };
    }
    expectedTotal = total;
    expectedPageSize = size;
    if (rows.length === total) return { rows, complete: true };
    if (items.length !== size) return { rows, complete: false };
  }
  return { rows, complete: false, reachedCeiling: true };
}

function buildPageUrl(page: number, url: string) {
  return page === 1 ? url : url + (url.includes("?") ? "&" : "?") + "page=" + page;
}
