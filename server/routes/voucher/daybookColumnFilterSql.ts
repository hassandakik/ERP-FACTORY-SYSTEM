import type { ColumnHeaderFilters, HeaderValue } from "@shared/columnHeaderFilters";
import type { HeaderCondition } from "@shared/columnHeaderConditions";
import {
  daybookColumnContract,
  daybookColumnFields,
  daybookColumnKinds,
  type DaybookColumnField,
} from "@shared/daybookColumnHeaders";
import type { DaybookBind } from "./daybookPaginationQueries";
import { defined } from "@shared/defined";

const expressions: Record<DaybookColumnField, string> = {
  date: "sort_date::text",
  type: "CASE WHEN row_type = 'offload' THEN 'Offload' ELSE payload->>'voucherType' END",
  description: `CASE WHEN row_type = 'offload'
    THEN concat_ws(' — ', NULLIF(payload->>'containerNumber', ''), NULLIF(payload->>'locationName', ''))
    ELSE COALESCE(NULLIF(payload->>'description', ''), NULLIF(payload->>'voucherType', '')) END`,
  amount: `CASE
    WHEN payload ? 'retailTransferId' THEN NULL
    WHEN row_type = 'offload' THEN NULLIF(payload->>'itemsTotal', '')
    ELSE NULLIF(payload->>'totalAmount', '') END`,
};

/** Escapes user text for a literal PostgreSQL LIKE match. */
export function escapeDaybookLikeLiteral(value: string): string {
  return value.replace(/[\\%_]/g, "\\$&");
}

export function parseDaybookHeaders(value: unknown) {
  return daybookColumnContract.parse(value);
}

function selectedCondition(field: DaybookColumnField, values: readonly HeaderValue[], bind: DaybookBind): string {
  const expression = expressions[field];
  const nonblank = values.filter((value): value is string => value !== null);
  const pieces: string[] = [];
  if (nonblank.length) pieces.push(`${expression} = ANY(${bind(nonblank)}::text[])`);
  if (values.includes(null)) pieces.push(`NULLIF(${expression}, '') IS NULL`);
  return pieces.length ? `(${pieces.join(" OR ")})` : "FALSE";
}

function conditionSql(field: DaybookColumnField, condition: HeaderCondition, bind: DaybookBind): string {
  const expression = expressions[field];
  if (daybookColumnKinds[field] === "text") {
    const lower = condition.value.toLocaleLowerCase();
    const value = bind(condition.operator === "contains" ? escapeDaybookLikeLiteral(lower) : lower);
    return condition.operator === "contains"
      ? `LOWER(COALESCE(${expression}, '')) LIKE ('%' || ${value} || '%') ESCAPE '\\'`
      : `LOWER(COALESCE(${expression}, '')) = ${value}`;
  }
  const cast = daybookColumnKinds[field] === "number" ? `NULLIF(${expression}, '')::numeric` : expression;
  const first = bind(condition.value);
  if (condition.operator === "between")
    return `${cast} BETWEEN ${first} AND ${bind(defined(condition.end, "between upper bound"))}`;
  const operators = { equals: "=", gte: ">=", lte: "<=", gt: ">", lt: "<" } as const;
  if (condition.operator === "contains") throw new Error("Invalid numeric or date condition");
  const operator = operators[condition.operator];
  return `${cast} ${operator} ${first}`;
}

export function daybookHeaderWhere(
  headers: ColumnHeaderFilters<DaybookColumnField>,
  bind: DaybookBind,
  ignore?: DaybookColumnField
): string {
  const conditions: string[] = [];
  for (const field of daybookColumnFields) {
    if (field === ignore) continue;
    const selection = headers.filters[field];
    if (selection) {
      const selected = selectedCondition(field, selection.values, bind);
      conditions.push(selection.mode === "include" ? selected : `NOT COALESCE(${selected}, FALSE)`);
    }
    const condition = headers.conditions?.[field];
    if (condition) conditions.push(conditionSql(field, condition, bind));
  }
  return conditions.length ? conditions.join(" AND ") : "TRUE";
}

export function daybookHeaderOrder(headers: ColumnHeaderFilters<DaybookColumnField>) {
  const sort = headers.sort;
  return sort
    ? {
        expression:
          daybookColumnKinds[sort.field] === "number"
            ? `NULLIF(${expressions[sort.field]}, '')::numeric`
            : expressions[sort.field],
        direction: (sort.direction === "asc" ? "ASC" : "DESC") as "ASC" | "DESC",
      }
    : null;
}

export function daybookFacetExpression(field: DaybookColumnField): string {
  return expressions[field];
}
