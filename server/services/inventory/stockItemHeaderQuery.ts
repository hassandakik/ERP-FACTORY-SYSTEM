import { and, asc, sql, type SQL } from "drizzle-orm";
import { stockCategories, stockGrades, stockGroups, stockItemCodeAliases, stockItems } from "@shared/schema";
import type {
  HeaderSelection,
  HeaderValue,
  StockItemHeaderField,
  StockItemHeaders,
} from "@shared/stockItemHeaderFilters";
import { db } from "../../db";

const scopedAliases = sql`${stockItemCodeAliases.companyId} = ${stockItems.companyId}
  AND ${stockItemCodeAliases.stockItemId} = ${stockItems.id}
  AND ${stockItemCodeAliases.aliasCode} <> ''`;

function columnValue(field: StockItemHeaderField): SQL<HeaderValue> {
  switch (field) {
    case "name":
      return sql`nullif(${stockItems.name}, '')`;
    case "status":
      return sql`CASE WHEN ${stockItems.active} THEN 'Active' ELSE 'Inactive' END`;
    case "group":
      return sql`(SELECT nullif(${stockGroups.name}, '') FROM ${stockGroups}
      WHERE ${stockGroups.id} = ${stockItems.stockGroupId} AND ${stockGroups.companyId} = ${stockItems.companyId}
        AND ${stockGroups.deletedAt} IS NULL)`;
    case "grade":
      return sql`(SELECT nullif(${stockGrades.name}, '') FROM ${stockGrades}
      WHERE ${stockGrades.id} = ${stockItems.gradeId} AND ${stockGrades.companyId} = ${stockItems.companyId})`;
    case "category":
      return sql`(SELECT nullif(${stockCategories.name}, '') FROM ${stockCategories}
      WHERE ${stockCategories.id} = ${stockItems.categoryId} AND ${stockCategories.companyId} = ${stockItems.companyId})`;
    case "aliases":
      return sql`(SELECT min(${stockItemCodeAliases.aliasCode}) FROM ${stockItemCodeAliases}
      WHERE ${scopedAliases})`;
  }
}

function matches(field: StockItemHeaderField, selection: HeaderSelection): SQL {
  const strings = selection.values.filter((value): value is string => value !== null);
  // Bind each entry. No user value becomes a SQL identifier or fragment.
  const inList = (value: SQL) =>
    strings.length
      ? sql`${value} IN (${sql.join(
          strings.map((s) => sql`${s}`),
          sql`, `
        )})`
      : sql`false`;
  const blanks = selection.values.includes(null);
  let selected: SQL;
  if (field === "aliases") {
    const matchingAlias = sql`EXISTS (SELECT 1 FROM ${stockItemCodeAliases}
      WHERE ${scopedAliases} AND ${inList(sql`${stockItemCodeAliases.aliasCode}`)})`;
    const noAlias = sql`NOT EXISTS (SELECT 1 FROM ${stockItemCodeAliases} WHERE ${scopedAliases})`;
    selected = blanks ? sql`(${matchingAlias} OR ${noAlias})` : matchingAlias;
  } else {
    const value = columnValue(field);
    const exact = sql`coalesce(${inList(value)}, false)`;
    selected = blanks ? sql`(${exact} OR ${value} IS NULL)` : exact;
  }
  return selection.mode === "exclude" ? sql`NOT (${selected})` : selected;
}

export function stockItemHeaderConditions(headers: StockItemHeaders, skip?: StockItemHeaderField): SQL[] {
  const predicates = (Object.keys(headers.filters) as StockItemHeaderField[]).flatMap((field) => {
    const selection = headers.filters[field];
    return field !== skip && selection ? [matches(field, selection)] : [];
  });
  const name = headers.conditions?.name;
  if (skip !== "name" && name) {
    const value = columnValue("name");
    // Use bound literal text, not a LIKE pattern. %, _ and backslash have no wildcard meaning.
    if (name.operator === "contains") predicates.push(sql`strpos(lower(${value}), lower(${name.value})) > 0`);
    if (name.operator === "equals") predicates.push(sql`lower(${value}) = lower(${name.value})`);
  }
  return predicates;
}

export function stockItemHeaderOrder(headers: StockItemHeaders): SQL[] {
  if (!headers.sort) return [asc(stockItems.name), asc(stockItems.id)];
  const expr = columnValue(headers.sort.field);
  // NULLS LAST for either direction; ID stabilizes pages and all-page export.
  const direction = headers.sort.direction === "desc" ? sql`desc` : sql`asc`;
  return [sql`lower(${expr}) ${direction} nulls last`, sql`${expr} ${direction} nulls last`, asc(stockItems.id)];
}

const FACET_SIZE = 75;

export async function stockItemHeaderValues(input: {
  baseConditions: (SQL | undefined)[];
  headers: StockItemHeaders;
  field: StockItemHeaderField;
  search: string;
  offset: number;
}) {
  const { field, headers, baseConditions, search, offset } = input;
  const value = field === "aliases" ? sql<HeaderValue>`${stockItemCodeAliases.aliasCode}` : columnValue(field);
  const aliasJoin = field === "aliases" ? sql`LEFT JOIN ${stockItemCodeAliases} ON ${scopedAliases}` : sql``;
  const where = and(
    ...baseConditions,
    ...stockItemHeaderConditions(headers, field),
    search ? sql`strpos(lower(coalesce(${value}, '(Blanks)')), lower(${search})) > 0` : undefined
  );
  // Keep table qualifiers inside correlated label subqueries; the builder's
  // single-table SELECT rewrites SQL expression columns as unqualified.
  const { rows } = await db.execute<{ value: HeaderValue }>(sql`
    SELECT DISTINCT ${value} AS value
    FROM ${stockItems} ${aliasJoin}
    WHERE ${where ?? sql`true`}
    ORDER BY value ASC NULLS FIRST
    LIMIT ${FACET_SIZE + 1} OFFSET ${offset}
  `);
  return {
    values: rows.slice(0, FACET_SIZE).map((row) => row.value),
    nextOffset: rows.length > FACET_SIZE ? offset + FACET_SIZE : null,
  };
}
