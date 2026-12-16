import { sql, type SQL } from "drizzle-orm";
import { db } from "../../db";
import { resultRows } from "../../lib/queryResult";
import {
  monthlyBaleContract,
  monthlyBaleFields,
  monthlyBaleHeaderKinds,
  MONTHLY_BALE_FACET_LIMIT,
  type MonthlyBaleView,
  type MonthlyBaleHeaders,
  type MonthlyBaleField,
} from "@shared/monthlyProductionBaleHeaders";
import { defined } from "@shared/defined";

type Product = { name: string; articleCode: string };
type HeaderRequest = {
  headers: MonthlyBaleHeaders;
  encoded: string | null;
  facet?: { field: MonthlyBaleField; search: string; offset: number };
};
type Row = Record<string, unknown>;

export function parseMonthlyBaleHeaderRequest(
  query: Record<string, unknown>,
  view: MonthlyBaleView
): HeaderRequest | null {
  const contract = monthlyBaleContract(view);
  const headers = contract.parse(query.headerFilters);
  if (!headers) return null;
  const request: HeaderRequest = { headers, encoded: contract.encode(headers) ? String(query.headerFilters) : null };
  if (query.headerField === undefined) {
    return query.headerSearch === undefined && query.headerOffset === undefined ? request : null;
  }
  if (!contract.isField(query.headerField)) return null;
  if (query.headerSearch !== undefined && (typeof query.headerSearch !== "string" || query.headerSearch.length > 200))
    return null;
  const offsetText = query.headerOffset ?? "0";
  if (typeof offsetText !== "string" || !/^\d+$/.test(offsetText)) return null;
  const offset = Number(offsetText);
  if (!Number.isSafeInteger(offset) || offset > 100000) return null;
  return { ...request, facet: { field: query.headerField, search: String(query.headerSearch ?? "").trim(), offset } };
}

/** Condensed dates are grouped before any filter, not after a page of individual bales. */
function reportRows(source: SQL, view: MonthlyBaleView) {
  if (view === "condensed") {
    const date = sql`COALESCE(b.stock_entry_date::date, b.created_at::date)`;
    return sql`SELECT ${date}::text AS date, MAX(p.name) AS "productName",
      COUNT(*)::int AS quantity, COALESCE(SUM(b.weight_kg), 0)::text AS "weightKg"
      ${source} GROUP BY ${date}`;
  }
  return sql`SELECT b.id, b.bale_code AS "baleCode", b.reference_number AS "referenceNumber",
    b.article_code AS "articleCode", b.product_name AS "productName", b.weight_kg::text AS "weightKg",
    b.quantity, b.status, b.stock_entry_date::text AS "stockEntryDate", b.finalized_at AS "finalizedAt",
    b.category, b.grade, b.worker_name AS "workerName", l.name AS "locationName", b.created_at AS "createdAtSort"
    ${source}`;
}

function expression(field: MonthlyBaleField, view: MonthlyBaleView, product: Product): SQL {
  switch (field) {
    case "date":
      return view === "condensed"
        ? sql`date::date`
        : sql`COALESCE(NULLIF("stockEntryDate", '')::date, "finalizedAt"::date)`;
    case "product":
      return view === "condensed"
        ? sql`COALESCE("productName", ${product.name})`
        : sql`NULLIF(CONCAT_WS(' — ', COALESCE(NULLIF("productName", ''), ${product.name}), COALESCE(NULLIF("articleCode", ''), ${product.articleCode})), '')`;
    case "quantity":
      return sql`COALESCE(quantity, 0)`;
    case "weight":
      return sql`COALESCE(NULLIF("weightKg", '')::numeric, 0)`;
    case "reference":
      return sql`NULLIF("referenceNumber", '')`;
    case "code":
      return sql`NULLIF("baleCode", '')`;
    case "categoryGrade":
      return sql`NULLIF(CONCAT_WS(' · ', NULLIF(category, ''), NULLIF(grade, '')), '')`;
    case "location":
      return sql`NULLIF("locationName", '')`;
    case "status":
      return sql`NULLIF(REPLACE(status, '_', ' '), '')`;
  }
}

/** Field SQL is allowlisted. User values are always bound, never interpolated as raw SQL. */
function whereFor(
  headers: MonthlyBaleHeaders,
  view: MonthlyBaleView,
  product: Product,
  ignore?: MonthlyBaleField
): SQL {
  const predicates: SQL[] = [];
  for (const field of monthlyBaleFields(view)) {
    if (field === ignore) continue;
    const expr = expression(field, view, product);
    const selection = headers.filters[field];
    const rule = headers.conditions?.[field];
    if (selection) {
      const values = selection.values.filter((v): v is string => v !== null);
      const exact = values.length
        ? sql`(${expr})::text IN (${sql.join(
            values.map((v) => sql`${v}`),
            sql`, `
          )})`
        : sql`FALSE`;
      const selected = selection.values.includes(null) ? sql`(${exact} OR (${expr}) IS NULL)` : exact;
      predicates.push(selection.mode === "exclude" ? sql`NOT COALESCE((${selected}), FALSE)` : selected);
    }
    if (!rule) continue;
    const kind = monthlyBaleHeaderKinds[field];
    if (kind === "text") {
      predicates.push(
        rule.operator === "contains"
          ? sql`POSITION(${rule.value.toLowerCase()} IN LOWER(${expr})) > 0`
          : sql`LOWER(${expr}) = ${rule.value.toLowerCase()}`
      );
      continue;
    }
    const operand = (value: string) => (kind === "date" ? sql`${value}::date` : sql`${value}::numeric`);
    const low = operand(rule.value);
    switch (rule.operator) {
      case "equals":
        predicates.push(sql`(${expr}) = ${low}`);
        break;
      case "gte":
        predicates.push(sql`(${expr}) >= ${low}`);
        break;
      case "lte":
        predicates.push(sql`(${expr}) <= ${low}`);
        break;
      case "between":
        predicates.push(sql`(${expr}) BETWEEN ${low} AND ${operand(defined(rule.end, "between filter end"))}`);
        break;
    }
  }
  return predicates.length ? sql.join(predicates, sql` AND `) : sql`TRUE`;
}

function orderFor(headers: MonthlyBaleHeaders, view: MonthlyBaleView, product: Product): SQL {
  const fallback =
    view === "condensed" ? sql`date DESC` : sql`"stockEntryDate" DESC NULLS LAST, "createdAtSort" DESC, id DESC`;
  if (!headers.sort) return fallback;
  const { field, direction } = headers.sort;
  const expr = expression(field, view, product);
  const value = monthlyBaleHeaderKinds[field] === "text" ? sql`LOWER(${expr})` : expr;
  return sql`${value} ${direction === "asc" ? sql`ASC` : sql`DESC`} NULLS LAST, ${fallback}`;
}

export async function monthlyBaleFacet(source: SQL, view: MonthlyBaleView, product: Product, request: HeaderRequest) {
  const { field, search, offset } = defined(request.facet, "header facet request");
  const expr = expression(field, view, product);
  const where = whereFor(request.headers, view, product, field);
  const sort =
    monthlyBaleHeaderKinds[field] === "text"
      ? sql`LOWER(facets.value::text) NULLS LAST, facets.value`
      : sql`facets.value`;
  const result = await db.execute(sql`
    WITH report_rows AS (${reportRows(source, view)}), facets AS (
      SELECT DISTINCT ${expr} AS value FROM report_rows WHERE ${where}
    )
    SELECT value::text AS value FROM facets
    WHERE ${search ? sql`POSITION(${search.toLowerCase()} IN LOWER(COALESCE(value::text, '(Blanks)'))) > 0` : sql`TRUE`}
    ORDER BY ${sort} NULLS LAST LIMIT ${MONTHLY_BALE_FACET_LIMIT + 1} OFFSET ${offset}
  `);
  const values = resultRows<{ value: string | null }>(result).map((row) => row.value);
  return {
    values: values.slice(0, MONTHLY_BALE_FACET_LIMIT),
    nextOffset: values.length > MONTHLY_BALE_FACET_LIMIT ? offset + MONTHLY_BALE_FACET_LIMIT : null,
  };
}

export async function monthlyBaleFilteredRows(
  source: SQL,
  view: MonthlyBaleView,
  product: Product,
  headers: MonthlyBaleHeaders,
  limit: number,
  offset: number
) {
  const cte = sql`WITH report_rows AS (${reportRows(source, view)})`;
  const where = whereFor(headers, view, product);
  const order = orderFor(headers, view, product);
  const [count, rows] = await Promise.all([
    db.execute(sql`${cte} SELECT COUNT(*)::int AS total FROM report_rows WHERE ${where}`),
    db.execute(sql`${cte} SELECT * FROM report_rows WHERE ${where} ORDER BY ${order} LIMIT ${limit} OFFSET ${offset}`),
  ]);
  return { totalRows: Number(resultRows<{ total: number }>(count)[0]?.total ?? 0), rows: resultRows<Row>(rows) };
}
