/**
 * Generic SQL for allowlisted Excel-style header rules on server-paged lists.
 *
 * Every field maps to a fixed SQL expression supplied by the route (never to
 * user text); every user value is bound as a parameter. The predicates are
 * meant to run before LIMIT/OFFSET and COUNT so pages, counts and facets
 * describe the same filtered rows.
 */
import type { HeaderCondition, HeaderKind } from "@shared/columnHeaderConditions";
import type { ColumnHeaderFilters, HeaderValue } from "@shared/columnHeaderFilters";
import { sql, type SQL } from "drizzle-orm";

export type HeaderBind = (value: unknown) => string;
export type HeaderSqlColumns<Field extends string> = {
  fields: readonly Field[];
  kinds: Readonly<Record<Field, HeaderKind>>;
  /** Text-valued SQL expression per field (dates as YYYY-MM-DD, numbers as plain text). */
  expressions: Readonly<Record<Field, string>>;
};

/** Escapes user text for a literal PostgreSQL LIKE match with ESCAPE '\'. */
export function escapeLikeLiteral(value: string): string {
  return value.replace(/[\\%_]/g, "\\$&");
}

function typed<Field extends string>(columns: HeaderSqlColumns<Field>, field: Field): string {
  const expression = columns.expressions[field];
  if (columns.kinds[field] === "number") return `NULLIF(${expression}, '')::numeric`;
  if (columns.kinds[field] === "date") return `NULLIF(${expression}, '')::date`;
  return expression;
}

function selectedSql<Field extends string>(
  columns: HeaderSqlColumns<Field>,
  field: Field,
  values: readonly HeaderValue[],
  bind: HeaderBind
): string {
  const expression = columns.expressions[field];
  const nonblank = values.filter((value): value is string => value !== null);
  const pieces: string[] = [];
  if (nonblank.length) pieces.push(`${expression} = ANY(${bind(nonblank)}::text[])`);
  if (values.includes(null)) pieces.push(`NULLIF(${expression}, '') IS NULL`);
  return pieces.length ? `(${pieces.join(" OR ")})` : "FALSE";
}

function conditionSql<Field extends string>(
  columns: HeaderSqlColumns<Field>,
  field: Field,
  condition: HeaderCondition,
  bind: HeaderBind
): string {
  if (columns.kinds[field] === "text") {
    const expression = columns.expressions[field];
    const lower = condition.value.toLocaleLowerCase();
    if (condition.operator === "contains")
      return `LOWER(COALESCE(${expression}, '')) LIKE ('%' || ${bind(escapeLikeLiteral(lower))} || '%') ESCAPE '\\'`;
    // Text kinds only validate contains/equals; anything else matches nothing.
    return condition.operator === "equals" ? `LOWER(COALESCE(${expression}, '')) = ${bind(lower)}` : "FALSE";
  }
  const cast = columns.kinds[field] === "number" ? "::numeric" : "::date";
  const value = typed(columns, field);
  const { end } = condition;
  if (condition.operator === "between") {
    // A range without an upper bound (unvalidated input) matches nothing, as BETWEEN ... AND NULL would.
    if (end === undefined) return "FALSE";
    const low = `${bind(condition.value)}${cast}`;
    return `${value} BETWEEN ${low} AND ${bind(end)}${cast}`;
  }
  const first = `${bind(condition.value)}${cast}`;
  const operators = { equals: "=", gte: ">=", lte: "<=", gt: ">", lt: "<" } as const;
  const operator = operators[condition.operator as keyof typeof operators];
  // Unvalidated operators (callers that skip the contract) match nothing rather than build bad SQL.
  return operator ? `${value} ${operator} ${first}` : "FALSE";
}

/** AND of every active rule; `ignore` drops one field (for that field's own facet list). */
export function columnHeaderWhere<Field extends string>(
  columns: HeaderSqlColumns<Field>,
  headers: ColumnHeaderFilters<Field>,
  bind: HeaderBind,
  ignore?: Field
): string {
  const conditions: string[] = [];
  for (const field of columns.fields) {
    if (field === ignore) continue;
    const selection = headers.filters[field];
    if (selection) {
      const selected = selectedSql(columns, field, selection.values, bind);
      conditions.push(selection.mode === "include" ? selected : `NOT COALESCE(${selected}, FALSE)`);
    }
    const condition = headers.conditions?.[field];
    if (condition) conditions.push(conditionSql(columns, field, condition, bind));
  }
  return conditions.length ? conditions.join(" AND ") : "TRUE";
}

export const FACET_PAGE_SIZE = 75;

/**
 * One page of distinct values of `field` from `source` (a CTE or subquery
 * name), blanks last. Returns SQL selecting a single `values` jsonb array of
 * up to FACET_PAGE_SIZE + 1 entries; the caller trims and sets nextOffset.
 */
export function columnFacetSql<Field extends string>(
  columns: HeaderSqlColumns<Field>,
  request: { field: Field; search: string; offset: number; source: string },
  bind: HeaderBind
): string {
  const { field, search, offset, source } = request;
  const expression = columns.expressions[field];
  const searchSql = search
    ? `LOWER(COALESCE(NULLIF(${expression}, ''), '(blanks)')) LIKE ${bind(
        `%${escapeLikeLiteral(search.toLocaleLowerCase())}%`
      )} ESCAPE '\\'`
    : "TRUE";
  return `distinct_values AS (
      SELECT DISTINCT NULLIF(${expression}, '') AS value FROM ${source} WHERE ${searchSql}
    ), facet_page AS (
      SELECT value FROM distinct_values ORDER BY value IS NULL, value
      LIMIT ${FACET_PAGE_SIZE + 1} OFFSET ${bind(offset)}
    )
    SELECT COALESCE(jsonb_agg(value ORDER BY value IS NULL, value), '[]'::jsonb) AS values FROM facet_page`;
}

export function facetPage(rows: Array<{ values?: unknown }>, offset: number) {
  const found = Array.isArray(rows[0]?.values) ? (rows[0].values as HeaderValue[]) : [];
  return {
    values: found.slice(0, FACET_PAGE_SIZE),
    nextOffset: found.length > FACET_PAGE_SIZE ? offset + FACET_PAGE_SIZE : null,
  };
}

/** Validates the headerField/headerSearch/headerOffset facet request trio. */
export function parseFacetRequest<Field extends string>(
  query: Record<string, unknown>,
  isField: (value: unknown) => value is Field
): { field: Field; search: string; offset: number } | null | "invalid" {
  if (query.headerField === undefined) return null;
  const { headerField, headerSearch, headerOffset } = query;
  if (
    !isField(headerField) ||
    typeof headerSearch !== "string" ||
    headerSearch.length > 500 ||
    typeof headerOffset !== "string" ||
    !/^\d{1,7}$/.test(headerOffset)
  )
    return "invalid";
  return { field: headerField, search: headerSearch, offset: Number(headerOffset) };
}

/** ORDER BY prefix for an allowlisted header sort (typed, blanks last), or "" for none. */
export function columnHeaderOrder<Field extends string>(
  columns: HeaderSqlColumns<Field>,
  headers: ColumnHeaderFilters<Field> | undefined
): string {
  const sort = headers?.sort;
  if (!sort) return "";
  return `${typed(columns, sort.field)} ${sort.direction === "asc" ? "ASC" : "DESC"} NULLS LAST, `;
}

const TOKEN = "\u0000hdr";

/**
 * Builds header SQL for drizzle's `sql` tag: `build` receives a bind function
 * and returns SQL text; each bound value becomes a real drizzle parameter.
 */
export function headerSqlForDrizzle(build: (bind: HeaderBind) => string): SQL {
  const values: unknown[] = [];
  const text = build((value) => `${TOKEN}${values.push(value) - 1}${TOKEN}`);
  const parts = text.split(TOKEN);
  return sql.join(
    // sql.param keeps arrays as one bound value (drizzle would otherwise spread them into a list).
    parts.map((part, index) => (index % 2 === 1 ? sql`${sql.param(values[Number(part)])}` : sql.raw(part))),
    sql``
  );
}
