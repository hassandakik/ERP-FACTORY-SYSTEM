/**
 * Reads every structured page of a list endpoint that answers legacy callers
 * with an array cut at the server ceiling (server/lib/sqlListPage.ts). The only
 * sign of that cut is the X-Has-More header, which the shared readers do not
 * expose, so a screen that filters its loaded rows reads `?page=N&limit=250`
 * until a page reports `hasMore: false`. Rows repeated across pages (a new row
 * shifting later ones) are dropped by id. Past `maxPages` the rows are returned
 * with `complete: false` and must not get loaded-row column rules.
 */
export interface StructuredListPage<T> {
  items?: T[];
  hasMore?: boolean;
}

export interface CompleteStructuredList<T> {
  rows: T[];
  complete: boolean;
}

/** The server's largest structured page (LIST_PAGE_MAX_LIMIT). */
export const STRUCTURED_PAGE_LIMIT = 250;

export async function loadCompleteStructuredList<T extends { id: number }>(
  readPage: (page: number, limit: number) => Promise<StructuredListPage<T>>,
  options: { signal?: AbortSignal; maxPages?: number } = {}
): Promise<CompleteStructuredList<T>> {
  const maxPages = options.maxPages ?? 40;
  const rows: T[] = [];
  const seen = new Set<number>();
  for (let page = 1; page <= maxPages; page += 1) {
    if (options.signal?.aborted) throw new DOMException("The request was aborted", "AbortError");
    const body = await readPage(page, STRUCTURED_PAGE_LIMIT);
    for (const row of body.items ?? []) {
      if (seen.has(row.id)) continue;
      seen.add(row.id);
      rows.push(row);
    }
    if (!body.hasMore) return { rows, complete: true };
  }
  return { rows, complete: false };
}
