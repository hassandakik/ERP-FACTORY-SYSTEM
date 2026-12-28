/**
 * Answers for the read protocols that validate their envelope strictly, so the
 * generic page-mount fetch stubs can serve them with the stub's rows:
 *
 * - complete history (`?history=complete`): one page holding every row, bound
 *   to the requested company, with a snapshot token and no next page;
 * - the paged inventory list (`/api/inventory?page=&pageSize=`): the requested
 *   page of rows, each with an inventory id, and a consistent page count;
 * - the paged bales list (`/api/factory/bales?page=&limit=`): `{ items, total }`.
 *
 * Returns undefined for any other URL, so the caller's usual answer applies.
 */
export function completeReadAnswer(rawUrl: string, rows: ReadonlyArray<Record<string, unknown>>): unknown {
  const url = new URL(rawUrl, "http://localhost");
  const query = url.searchParams;
  if (query.get("history") === "complete") {
    const companyId = Number(query.get("historyCompanyId"));
    const offset = Number(query.get("historyOffset") ?? 0);
    const items = offset === 0 ? rows.map((row) => ({ ...row, companyId })) : [];
    return { companyId, snapshotToken: "seeded-snapshot", offset, total: rows.length, items, nextOffset: null };
  }
  if (url.pathname === "/api/inventory" && query.has("page") && query.has("pageSize")) {
    const page = Number(query.get("page"));
    const pageSize = Number(query.get("pageSize"));
    const data = rows
      .map((row, index) => ({ ...row, inventoryId: index + 1 }))
      .slice((page - 1) * pageSize, page * pageSize);
    return { data, total: rows.length, page, pageSize, totalPages: Math.ceil(rows.length / pageSize) };
  }
  if (url.pathname === "/api/factory/bales" && query.has("page") && query.has("limit")) {
    const page = Number(query.get("page"));
    const limit = Number(query.get("limit"));
    const items = rows.slice((page - 1) * limit, page * limit);
    return { items, total: rows.length, page, limit, totalPages: Math.ceil(rows.length / limit) };
  }
  return undefined;
}
