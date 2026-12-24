import { and, asc, desc, inArray, sql, type SQL } from "drizzle-orm";
import { retailPosSales } from "@shared/schema";
import {
  retailSalesHistoryHeaderFields,
  retailSalesHistoryHeaderKinds,
  type RetailSalesHistoryHeaderField,
  type RetailSalesHistoryHeaders,
} from "@shared/retailSalesHistoryHeaderFilters";
import { parseHeaderOperand } from "@shared/columnHeaderConditions";
import { defined } from "@shared/defined";

export function historyHeaderExpression(field: RetailSalesHistoryHeaderField, timeZone: string): SQL {
  if (field === "receipt") return sql`${retailPosSales.id}`;
  if (field === "date")
    return sql`TO_CHAR(${retailPosSales.createdAt} AT TIME ZONE 'UTC' AT TIME ZONE ${timeZone}, 'YYYY-MM-DD')`;
  if (field === "customer") return sql`COALESCE(NULLIF(BTRIM(${retailPosSales.customerName}), ''), 'Walk-in')`;
  return sql`${retailPosSales.status}`;
}

export function historyHeaderPredicate(
  headers: RetailSalesHistoryHeaders,
  timeZone: string,
  skip?: RetailSalesHistoryHeaderField
): SQL | undefined {
  const predicates: SQL[] = [];
  for (const field of retailSalesHistoryHeaderFields) {
    if (field === skip) continue;
    const expression = historyHeaderExpression(field, timeZone);
    const selection = headers.filters[field];
    if (selection) {
      const strings = selection.values.filter((value): value is string => value !== null);
      const values = field === "receipt" ? strings.map(Number).filter(Number.isFinite) : strings;
      const exact = values.length ? inArray(expression, values) : sql`FALSE`;
      const selected = selection.values.includes(null) ? sql`(${exact} OR ${expression} IS NULL)` : exact;
      predicates.push(selection.mode === "exclude" ? sql`NOT COALESCE(${selected}, FALSE)` : selected);
    }
    const condition = headers.conditions?.[field];
    if (!condition) continue;
    const kind = retailSalesHistoryHeaderKinds[field];
    const low = parseHeaderOperand(kind, condition.value);
    if (kind === "text") {
      const normalized = String(low).toLowerCase();
      predicates.push(
        condition.operator === "equals"
          ? sql`LOWER(${expression}) = ${normalized}`
          : sql`POSITION(${normalized} IN LOWER(${expression})) > 0`
      );
    } else if (condition.operator === "equals") predicates.push(sql`${expression} = ${low}`);
    else if (condition.operator === "gte") predicates.push(sql`${expression} >= ${low}`);
    else if (condition.operator === "lte") predicates.push(sql`${expression} <= ${low}`);
    else if (condition.operator === "gt") predicates.push(sql`${expression} > ${low}`);
    else if (condition.operator === "lt") predicates.push(sql`${expression} < ${low}`);
    else if (condition.operator === "between")
      predicates.push(
        sql`${expression} BETWEEN ${low} AND ${parseHeaderOperand(kind, defined(condition.end, "between upper bound"))}`
      );
  }
  return predicates.length ? and(...predicates) : undefined;
}

/** Use the identical stable order for rows and the complete CSV export. */
export function historyHeaderOrder(headers: RetailSalesHistoryHeaders, timeZone: string): SQL[] {
  if (!headers.sort) return [desc(retailPosSales.createdAt), desc(retailPosSales.id)];
  const raw = historyHeaderExpression(headers.sort.field, timeZone);
  const expression = retailSalesHistoryHeaderKinds[headers.sort.field] === "text" ? sql`LOWER(${raw})` : raw;
  const direction = headers.sort.direction === "asc" ? asc : desc;
  return [direction(expression), desc(retailPosSales.id)];
}

export function validHistoryTimeZone(value: unknown): string | null {
  if (value === undefined) return "UTC";
  if (typeof value !== "string" || value.length > 64 || !/^[A-Za-z0-9_+\-/]+$/.test(value)) return null;
  // Reject syntactically valid but nonexistent zone names before querying.
  try {
    new Intl.DateTimeFormat("en", { timeZone: value });
    return value;
  } catch {
    return null;
  }
}
