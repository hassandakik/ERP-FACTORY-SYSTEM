import { and, asc, eq, isNull, or, sql, type SQL } from "drizzle-orm";
import { stockItems } from "@shared/schema";
import type { HeaderSelection, HeaderValue } from "@shared/columnHeaderFilters";
import type { StockQueryDirectoryField } from "@shared/stockQueryDirectoryHeaders";
import type { ColumnHeaderFilters } from "@shared/columnHeaderFilters";
import { db } from "../../db";
import { punctuationInsensitiveSearch } from "../../lib/searchNormalization";

export type StockQueryDirectoryHeaders = ColumnHeaderFilters<StockQueryDirectoryField>;

function value(field: StockQueryDirectoryField): SQL<HeaderValue> {
  if (field === "code") return sql`nullif(${stockItems.code}, '')`;
  if (field === "name") return sql`nullif(${stockItems.name}, '')`;
  return sql`CASE WHEN ${stockItems.active} THEN 'Active' ELSE 'Inactive' END`;
}

function selection(field: StockQueryDirectoryField, selected: HeaderSelection): SQL {
  const strings = selected.values.filter((entry): entry is string => entry !== null);
  const expression = value(field);
  const exact = strings.length
    ? sql`${expression} IN (${sql.join(
        strings.map((entry) => sql`${entry}`),
        sql`, `
      )})`
    : sql`false`;
  const matches = selected.values.includes(null) ? sql`(${exact} OR ${expression} IS NULL)` : exact;
  return selected.mode === "exclude" ? sql`NOT (${matches})` : matches;
}

export function stockQueryDirectoryConditions(
  headers: StockQueryDirectoryHeaders,
  skip?: StockQueryDirectoryField
): SQL[] {
  const conditions = (Object.keys(headers.filters) as StockQueryDirectoryField[]).flatMap((field) => {
    const selected = headers.filters[field];
    return field !== skip && selected ? [selection(field, selected)] : [];
  });
  for (const field of ["code", "name", "status"] as const) {
    const condition = headers.conditions?.[field];
    if (field === skip || !condition) continue;
    const expression = value(field);
    if (condition.operator === "contains")
      conditions.push(sql`strpos(lower(${expression}), lower(${condition.value})) > 0`);
    if (condition.operator === "equals") conditions.push(sql`lower(${expression}) = lower(${condition.value})`);
  }
  return conditions;
}

export function stockQueryDirectoryOrder(headers: StockQueryDirectoryHeaders): SQL[] {
  if (!headers.sort) return [asc(stockItems.name), asc(stockItems.id)];
  const expression = value(headers.sort.field);
  const direction = headers.sort.direction === "desc" ? sql`desc` : sql`asc`;
  return [
    sql`lower(${expression}) ${direction} nulls last`,
    sql`${expression} ${direction} nulls last`,
    asc(stockItems.id),
  ];
}

const FACET_SIZE = 75;
export async function stockQueryDirectoryFacet(input: {
  baseConditions: (SQL | undefined)[];
  headers: StockQueryDirectoryHeaders;
  field: StockQueryDirectoryField;
  search: string;
  offset: number;
}) {
  const expression = value(input.field);
  const where = and(
    ...input.baseConditions,
    ...stockQueryDirectoryConditions(input.headers, input.field),
    input.search ? sql`strpos(lower(coalesce(${expression}, '(Blanks)')), lower(${input.search})) > 0` : undefined
  );
  const { rows } = await db.execute<{ value: HeaderValue }>(sql`
    SELECT DISTINCT ${expression} AS value
    FROM ${stockItems}
    WHERE ${where ?? sql`true`}
    ORDER BY value ASC NULLS FIRST
    LIMIT ${FACET_SIZE + 1} OFFSET ${input.offset}
  `);
  return {
    values: rows.slice(0, FACET_SIZE).map((row) => row.value),
    nextOffset: rows.length > FACET_SIZE ? input.offset + FACET_SIZE : null,
  };
}

/** The company's live stock items, narrowed by a name or code search. */
export function stockQueryBaseConditions(companyId: number, search: string): (SQL | undefined)[] {
  const conditions: (SQL | undefined)[] = [eq(stockItems.companyId, companyId), isNull(stockItems.deletedAt)];
  if (search) {
    conditions.push(
      or(punctuationInsensitiveSearch(stockItems.name, search), punctuationInsensitiveSearch(stockItems.code, search))
    );
  }
  return conditions;
}

/** One page of the Stock Query item list and the number of matching items. */
export async function loadStockQueryDirectoryPage(
  baseConditions: (SQL | undefined)[],
  headers: StockQueryDirectoryHeaders,
  page: number,
  pageSize: number
) {
  const where = and(...baseConditions, ...stockQueryDirectoryConditions(headers));
  const [countRows, data] = await Promise.all([
    db
      .select({ total: sql<number>`count(*)::int` })
      .from(stockItems)
      .where(where),
    db
      .select({ id: stockItems.id, code: stockItems.code, name: stockItems.name, active: stockItems.active })
      .from(stockItems)
      .where(where)
      .orderBy(...stockQueryDirectoryOrder(headers))
      .limit(pageSize)
      .offset((page - 1) * pageSize),
  ]);
  return { data, total: countRows[0]?.total ?? 0 };
}
