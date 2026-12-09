/**
 * List pagination done in SQL, for the heavy list endpoints that the runtime
 * pagination bridge (server/runtime/apiPagination.mjs) used to slice after the
 * handler had loaded every row.
 *
 * The request contract is the bridge's: `page`, `limit`, `pageSize`, `offset`
 * or `pagination=1` ask for a structured page; a request with none of them is
 * a legacy caller that receives a plain array of at most the default limit.
 * A handler that pages in SQL sends through these helpers, which mark the
 * response so the bridge passes it through untouched, and say explicitly when
 * rows were left out: `hasMore` in a structured page, the `X-Has-More` header
 * on a legacy array (whose shape cannot carry a field).
 */
import type { Response } from "express";

import { logger } from "./logger";

function readPositiveInt(value: unknown, fallback: number): number {
  const parsed = Number.parseInt(String(value ?? ""), 10);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : fallback;
}

/** Same environment knobs and defaults as the bridge. */
export const LIST_PAGE_MAX_LIMIT = readPositiveInt(process.env.API_PAGINATION_MAX_LIMIT, 250);
export const LIST_PAGE_DEFAULT_LIMIT = Math.min(
  readPositiveInt(process.env.API_PAGINATION_DEFAULT_LIMIT, 100),
  LIST_PAGE_MAX_LIMIT
);

/** res.locals flag the bridge checks before slicing a response. */
export const SQL_PAGINATED_LOCAL = "sqlPaginated";

type Query = Record<string, unknown>;

export function wantsListPagination(query: Query): boolean {
  return (
    query.pagination === "1" ||
    query.page !== undefined ||
    query.limit !== undefined ||
    query.pageSize !== undefined ||
    query.offset !== undefined
  );
}

export function parseListPagination(query: Query): { page: number; limit: number; offset: number } {
  const limit = Math.min(readPositiveInt(query.limit ?? query.pageSize, LIST_PAGE_DEFAULT_LIMIT), LIST_PAGE_MAX_LIMIT);
  if (query.offset !== undefined) {
    const offset = Math.max(0, Number.parseInt(String(query.offset), 10) || 0);
    return { page: Math.floor(offset / limit) + 1, limit, offset };
  }
  const page = readPositiveInt(query.page, 1);
  return { page, limit, offset: (page - 1) * limit };
}

export function markSqlPaginated(res: Response): void {
  res.locals[SQL_PAGINATED_LOCAL] = true;
}

function setPageHeaders(
  res: Response,
  page: { total: number | null; page: number; limit: number; hasMore: boolean; defaultApplied: boolean }
) {
  const exposed = ["X-Page", "X-Page-Size", "X-Default-Limit-Applied", "X-Has-More"];
  if (page.total !== null) {
    res.setHeader("X-Total-Count", String(page.total));
    res.setHeader("X-Total-Pages", String(page.total === 0 ? 0 : Math.ceil(page.total / page.limit)));
    exposed.unshift("X-Total-Count", "X-Total-Pages");
  }
  res.setHeader("X-Page", String(page.page));
  res.setHeader("X-Page-Size", String(page.limit));
  res.setHeader("X-Default-Limit-Applied", page.defaultApplied ? "true" : "false");
  res.setHeader("X-Has-More", page.hasMore ? "true" : "false");
  res.setHeader("Access-Control-Expose-Headers", exposed.join(", "));
}

/**
 * A legacy caller's array: only the first `limit` of `rows` are sent. Whether
 * rows were left out comes from `hasMore` when given, else from `total`,
 * else from `rows` holding a row past `limit` (read for that purpose).
 */
export function sendLegacyListPage<T>(
  res: Response,
  rows: T[],
  { limit, total = null, hasMore: knownHasMore }: { limit: number; total?: number | null; hasMore?: boolean }
) {
  const hasMore = knownHasMore ?? (total !== null ? total > limit : rows.length > limit);
  markSqlPaginated(res);
  setPageHeaders(res, { total, page: 1, limit, hasMore, defaultApplied: true });
  return res.json(rows.slice(0, limit));
}

/** A structured page, in the bridge's body shape plus `hasMore`. */
export function sendStructuredListPage<T>(
  res: Response,
  items: T[],
  { total, page, limit, offset }: { total: number; page: number; limit: number; offset: number }
) {
  const totalPages = total === 0 ? 0 : Math.ceil(total / limit);
  const hasMore = offset + items.length < total;
  markSqlPaginated(res);
  setPageHeaders(res, { total, page, limit, hasMore, defaultApplied: false });
  return res.json({
    items,
    total,
    page,
    limit,
    totalPages,
    hasNextPage: page < totalPages,
    hasPreviousPage: page > 1 && totalPages > 0,
    hasMore,
  });
}

/**
 * Ceiling for a legacy caller (no pagination parameter) of a list that used to
 * return every row. Lists under it answer exactly as before; a longer list is
 * cut at the ceiling in SQL, with `X-Has-More: true` and a warning in the log,
 * so memory and payload stay bounded. Read per call (API_LEGACY_LIST_CEILING).
 */
export function legacyListCeiling(): number {
  return readPositiveInt(process.env.API_LEGACY_LIST_CEILING, 5000);
}

export interface BoundedListQuery<T> {
  /** The list query with LIMIT/OFFSET applied, in the list's stable order. */
  rows: (limit: number, offset: number) => Promise<T[]>;
  /** Total row count for the structured page (same filter, no LIMIT). */
  count: () => Promise<number>;
}

/**
 * The one way to answer a formerly unbounded list endpoint with SQL bounds:
 * - `page`/`limit`/`pageSize`/`offset`/`pagination=1` -> the bridge's
 *   structured page (`items`, `total`, `hasMore` ...), LIMIT/OFFSET in SQL;
 * - no parameter -> the old plain array, at most legacyListCeiling() rows.
 */
export async function sendBoundedList<T>(
  req: { query: Query; path?: string },
  res: Response,
  query: BoundedListQuery<T>
) {
  if (wantsListPagination(req.query)) {
    const page = parseListPagination(req.query);
    const items = await query.rows(page.limit, page.offset);
    const total = await query.count();
    return sendStructuredListPage(res, items, { total, ...page });
  }
  const ceiling = legacyListCeiling();
  const rows = await query.rows(ceiling + 1, 0);
  if (rows.length > ceiling) {
    logger.warn("Legacy list response cut at the ceiling; the caller should page", { path: req.path, ceiling });
  }
  return sendLegacyListPage(res, rows, { limit: ceiling });
}
