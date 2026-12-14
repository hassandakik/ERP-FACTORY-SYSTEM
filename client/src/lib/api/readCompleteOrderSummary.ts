/** The order summary endpoints return legacy arrays with X-Total-Count, X-Page and
 * X-Page-Size. Do not apply local facets until every page is accounted for.
 * A partial/changed snapshot keeps all received rows visible and disables filters.
 */
import { captureCompanyReadSnapshot, assertCompanyReadSnapshot } from "@/lib/companyCacheScope";

export interface CompleteOrderList<T> {
  rows: T[];
  complete: boolean;
}

export async function readCompleteOrderSummary<T extends { id: number }>(
  url: string,
  signal?: AbortSignal,
  read: (url: string, signal?: AbortSignal) => Promise<Response> = (path, abort) =>
    fetch(path, { credentials: "include", signal: abort, cache: "no-store" })
): Promise<CompleteOrderList<T>> {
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
  for (let page = 1; page <= 100; page++) {
    if (signal?.aborted) throw new DOMException("Request aborted", "AbortError");
    const pageUrl = page === 1 ? url : url + (url.includes("?") ? "&" : "?") + "page=" + page;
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
  return { rows, complete: false };
}
