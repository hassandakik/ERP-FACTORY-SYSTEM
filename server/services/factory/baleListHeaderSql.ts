/**
 * Server-side column rules for the paged Factory bale lists (Bales History and
 * Master Bales). `rows` is a code-owned query over the company-scoped toolbar
 * result; every header field reads a fixed text column of it, and every user
 * value is a bound parameter (see server/lib/columnHeaderSql.ts). Rules run
 * before COUNT and LIMIT/OFFSET, and each facet list is read from the same
 * rows with every rule except its own.
 */
import { sql, type SQL } from "drizzle-orm";
import type { ColumnHeaderFilters } from "@shared/columnHeaderFilters";
import { db } from "../../db";
import { resultRows } from "../../lib/queryResult";
import {
  columnFacetSql,
  columnHeaderOrder,
  columnHeaderWhere,
  facetPage,
  headerSqlForDrizzle,
  parseFacetRequest,
  type HeaderSqlColumns,
} from "../../lib/columnHeaderSql";

type Contract<Field extends string> = {
  parse(value: unknown): ColumnHeaderFilters<Field> | null;
  encode(value: ColumnHeaderFilters<Field>): string | null;
  isField(value: unknown): value is Field;
};
export type BaleListHeaderRequest<Field extends string> = {
  headers: ColumnHeaderFilters<Field>;
  active: boolean;
  facet: { field: Field; search: string; offset: number } | null;
};

/** null means the request carried malformed rules or facet parameters (answer 400). */
export function parseBaleListHeaderRequest<Field extends string>(
  query: Record<string, unknown>,
  contract: Contract<Field>
): BaleListHeaderRequest<Field> | null {
  const headers = contract.parse(query.headerFilters);
  const facet = parseFacetRequest(query, contract.isField);
  if (!headers || facet === "invalid") return null;
  return { headers, active: contract.encode(headers) !== null, facet };
}

function where<Field extends string>(
  columns: HeaderSqlColumns<Field>,
  headers: ColumnHeaderFilters<Field>,
  ignore?: Field
): SQL {
  return headerSqlForDrizzle((bind) => columnHeaderWhere(columns, headers, bind, ignore));
}

/** One page of distinct values for a facet, over the rows matching every other rule. */
export async function baleListFacet<Field extends string>(
  rows: SQL,
  columns: HeaderSqlColumns<Field>,
  request: BaleListHeaderRequest<Field> & { facet: NonNullable<BaleListHeaderRequest<Field>["facet"]> }
) {
  const others = where(columns, request.headers, request.facet.field);
  const facet = headerSqlForDrizzle((bind) => columnFacetSql(columns, { ...request.facet, source: "filtered" }, bind));
  const result = await db.execute(
    sql`WITH report_rows AS (${rows}), filtered AS (SELECT * FROM report_rows WHERE ${others}), ${facet}`
  );
  return facetPage(resultRows<{ values?: unknown }>(result), request.facet.offset);
}

/**
 * Matching rows in header order then `fallback` (which must end in a unique
 * key so pages never overlap), with the matching and unfiltered counts.
 */
export async function baleListFilteredPage<Field extends string, Row extends Record<string, unknown>>(
  rows: SQL,
  columns: HeaderSqlColumns<Field>,
  page: { headers: ColumnHeaderFilters<Field>; fallback: SQL; limit: number; offset: number }
) {
  const matching = where(columns, page.headers);
  const order = headerSqlForDrizzle(() => columnHeaderOrder(columns, page.headers));
  const cte = sql`WITH report_rows AS (${rows})`;
  const [counts, found] = await Promise.all([
    db.execute(sql`${cte} SELECT COUNT(*) FILTER (WHERE ${matching})::int AS total,
      COUNT(*)::int AS unfiltered FROM report_rows`),
    db.execute(
      sql`${cte} SELECT * FROM report_rows WHERE ${matching}
        ORDER BY ${order}${page.fallback} LIMIT ${page.limit} OFFSET ${page.offset}`
    ),
  ]);
  const count = resultRows<{ total: number; unfiltered: number }>(counts)[0];
  return {
    rows: resultRows<Row>(found),
    total: Number(count?.total ?? 0),
    unfilteredTotal: Number(count?.unfiltered ?? 0),
  };
}
