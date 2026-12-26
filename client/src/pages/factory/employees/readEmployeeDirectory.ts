import { captureCompanyReadSnapshot, assertCompanyReadSnapshot } from "@/lib/companyCacheScope";
import { factoryStaffText } from "@/i18n/catalog/factory-staff";

/** Read the bounded employee directory without mistaking a capped list for a complete one. */
export async function readEmployeeDirectory<T extends { id: number }>(
  url: string,
  read: (path: string) => Promise<Response>,
  signal?: AbortSignal
): Promise<{ rows: T[]; complete: boolean }> {
  const scope = captureCompanyReadSnapshot();
  const checkAbort = () => {
    assertCompanyReadSnapshot(scope);
    if (signal?.aborted) throw new DOMException("Request aborted", "AbortError");
  };
  const validRows = (value: unknown): value is T[] =>
    Array.isArray(value) && value.every((row) => Number.isSafeInteger(row?.id));
  checkAbort();
  const first = await read(url);
  checkAbort();
  if (!first.ok) throw new Error(factoryStaffText("factory-staff.failedToFetchEmployees"));
  const legacy: unknown = await first.json();
  checkAbort();
  if (!validRows(legacy)) throw new Error(factoryStaffText("factory-staff.invalidEmployeeDirectoryRespon"));
  const partial = { rows: legacy, complete: false };
  const more = first.headers.get("X-Has-More");
  if (more === "false") return { rows: legacy, complete: new Set(legacy.map((r) => r.id)).size === legacy.length };
  if (more !== "true") return partial;

  const rows: T[] = [];
  const seen = new Set<number>();
  let total: number | undefined;
  let limit: number | undefined;
  for (let page = 1; page <= 200; page++) {
    checkAbort();
    const response = await loadResponse(read, url, page);
    checkAbort();
    if (!response.ok) throw new Error(factoryStaffText("factory-staff.failedToFetchEmployee"));
    const body = await response.json();
    checkAbort();
    const isInvalidDirectoryPage = () =>
      !body ||
      !validRows(body.items) ||
      body.page !== page ||
      !validPageCounts(body.total, body.limit) ||
      typeof body.hasMore !== "boolean" ||
      (total !== undefined && total !== body.total) ||
      (limit !== undefined && limit !== body.limit);
    if (isInvalidDirectoryPage()) return partial;
    total = body.total;
    limit = body.limit;
    for (const row of body.items as T[]) {
      if (seen.has(row.id)) return partial;
      seen.add(row.id);
      rows.push(row);
    }
    if (rows.length > body.total || body.hasMore !== rows.length < body.total) return partial;
    if (!body.hasMore) return { rows, complete: true };
    if (body.items.length !== body.limit) return partial;
  }
  return partial;
}

async function loadResponse(read: (path: string) => Promise<Response>, url: string, page: number) {
  return await read(url + (url.includes("?") ? "&" : "?") + "page=" + page + "&limit=250");
}
function validPageCounts(total: number, limit: number) {
  return Number.isSafeInteger(total) && total >= 0 && Number.isSafeInteger(limit) && limit > 0;
}
