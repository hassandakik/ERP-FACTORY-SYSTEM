/**
 * Retail Wave 2 physical stock-count sessions (Track D).
 *
 * Workflow: draft → counting → review → (recount → counting) → finalized, or canceled.
 * Finalization is a single transaction that locks the session, re-reads the live quantity
 * of every counted variant under the same inventory row lock every other stock writer
 * uses, and writes `stock_count` movements that reference the session. Nothing writes
 * inventory without a movement.
 */
import { and, asc, count, desc, eq, inArray, sql, sum, type SQL } from "drizzle-orm";
import { locations, retailStockCountSessions } from "@shared/schema";
import { db } from "../../../db";
import {
  retailStockCountHistoryFields,
  retailStockCountHistoryKinds,
  type RetailStockCountHistoryField,
  type RetailStockCountHistoryHeaders,
} from "@shared/retailStockCountHistoryHeaders";
import { parseHeaderOperand } from "@shared/columnHeaderConditions";
import { defined } from "@shared/defined";
import { toNumber } from "./loadRetailStockCountSession";
export { loadRetailStockCountSession, loadRetailStockCountVarianceReport } from "./loadRetailStockCountSession";

export interface RetailStockCountFilters {
  allowedLocationIds?: number[] | null;
  locationId?: number;
  status?: string;
  from?: Date;
  to?: Date;
  limit?: number;
}

function historyExpression(field: RetailStockCountHistoryField, timeZone: string): SQL {
  if (field === "session") return sql`${retailStockCountSessions.code}`;
  if (field === "status") return sql`${retailStockCountSessions.status}`;
  if (field === "location")
    return sql`COALESCE(NULLIF(BTRIM(${locations.name}), ''), '#' || ${retailStockCountSessions.locationId}::text)`;
  if (field === "created")
    return sql`TO_CHAR(${retailStockCountSessions.createdAt} AT TIME ZONE 'UTC' AT TIME ZONE ${timeZone}, 'YYYY-MM-DD')`;
  if (field === "lines") return sql`${retailStockCountSessions.lineCount}`;
  if (field === "counted") return sql`${retailStockCountSessions.countedLineCount}`;
  if (field === "variance") return sql`${retailStockCountSessions.varianceQuantityTotal}`;
  return sql`CASE WHEN ${retailStockCountSessions.finalizedAt} IS NULL THEN NULL ELSE TO_CHAR(${retailStockCountSessions.finalizedAt} AT TIME ZONE 'UTC' AT TIME ZONE ${timeZone}, 'YYYY-MM-DD') END`;
}

function historyPredicate(
  headers: RetailStockCountHistoryHeaders,
  timeZone: string,
  skip?: RetailStockCountHistoryField
) {
  const parts: SQL[] = [];
  for (const field of retailStockCountHistoryFields) {
    if (field === skip) continue;
    const expression = historyExpression(field, timeZone);
    const selection = headers.filters[field];
    const applySelection = () => {
      if (selection) {
        const strings = selection.values.filter((value): value is string => value !== null);
        const values =
          retailStockCountHistoryKinds[field] === "number" ? strings.map(Number).filter(Number.isFinite) : strings;
        const exact = values.length ? inArray(expression, values) : sql`FALSE`;
        const selected = selection.values.includes(null) ? sql`(${exact} OR ${expression} IS NULL)` : exact;
        parts.push(selection.mode === "exclude" ? sql`NOT COALESCE(${selected}, FALSE)` : selected);
      }
    };
    applySelection();
    const condition = headers.conditions?.[field];
    if (!condition) continue;
    const kind = retailStockCountHistoryKinds[field];
    const low = parseHeaderOperand(kind, condition.value);
    if (kind === "text") {
      const value = String(low).toLowerCase();
      parts.push(
        condition.operator === "equals"
          ? sql`LOWER(${expression}) = ${value}`
          : sql`POSITION(${value} IN LOWER(${expression})) > 0`
      );
      continue;
    }
    const applyCondition = () => {
      if (condition.operator === "equals") parts.push(sql`${expression} = ${low}`);
      if (condition.operator === "gte") parts.push(sql`${expression} >= ${low}`);
      if (condition.operator === "lte") parts.push(sql`${expression} <= ${low}`);
      if (condition.operator === "gt") parts.push(sql`${expression} > ${low}`);
      if (condition.operator === "lt") parts.push(sql`${expression} < ${low}`);
      if (condition.operator === "between")
        parts.push(
          sql`${expression} BETWEEN ${low} AND ${parseHeaderOperand(kind, defined(condition.end, "between filter end"))}`
        );
    };
    applyCondition();
  }
  return parts.length ? and(...parts) : undefined;
}

const baseStockCountWhere = (companyId: number, filters: RetailStockCountFilters) =>
  and(
    eq(retailStockCountSessions.companyId, companyId),
    filters.locationId ? eq(retailStockCountSessions.locationId, filters.locationId) : undefined,
    filters.allowedLocationIds ? inArray(retailStockCountSessions.locationId, filters.allowedLocationIds) : undefined,
    filters.status ? eq(retailStockCountSessions.status, filters.status) : undefined,
    filters.from ? sql`${retailStockCountSessions.createdAt} >= ${filters.from}` : undefined,
    filters.to ? sql`${retailStockCountSessions.createdAt} < ${filters.to}` : undefined
  );

export async function pageRetailStockCountSessions(input: {
  companyId: number;
  filters: RetailStockCountFilters;
  headers: RetailStockCountHistoryHeaders;
  timeZone: string;
  page: number;
  pageSize: number;
  facetField?: RetailStockCountHistoryField;
  facetSearch?: string;
  facetOffset?: number;
}) {
  const { companyId, filters, headers, timeZone } = input;
  const locationJoin = and(eq(locations.id, retailStockCountSessions.locationId), eq(locations.companyId, companyId));
  const base = baseStockCountWhere(companyId, filters);
  if (input.facetField) {
    const expression = historyExpression(input.facetField, timeZone);
    const search = input.facetSearch?.trim().toLowerCase();
    const rows = await db
      .select({ value: expression })
      .from(retailStockCountSessions)
      .leftJoin(locations, locationJoin)
      .where(
        and(
          base,
          historyPredicate(headers, timeZone, input.facetField),
          search ? sql`POSITION(${search} IN LOWER(COALESCE((${expression})::text, '(Blanks)'))) > 0` : undefined
        )
      )
      .groupBy(sql`1`) // by position, as the time zone parameter makes a repeated expression differ
      .orderBy(asc(sql`1`))
      .limit(76)
      .offset(input.facetOffset ?? 0);
    return {
      values: rows.slice(0, 75).map((row) => (row.value === null ? null : String(row.value))),
      nextOffset: rows.length > 75 ? (input.facetOffset ?? 0) + 75 : null,
    };
  }
  const where = and(base, historyPredicate(headers, timeZone));
  const [totalRow] = await db
    .select({ value: count() })
    .from(retailStockCountSessions)
    .leftJoin(locations, locationJoin)
    .where(where);
  const readTotal = async () => {
    const total = Number(totalRow?.value ?? 0);
    const totalPages = total ? Math.ceil(total / input.pageSize) : 0;
    const page = totalPages ? Math.min(input.page, totalPages) : 1;
    const rawOrder = headers.sort ? historyExpression(headers.sort.field, timeZone) : undefined;
    const order =
      headers.sort && rawOrder && retailStockCountHistoryKinds[headers.sort.field] === "text"
        ? sql`LOWER(${rawOrder})`
        : rawOrder;
    const direction = headers.sort?.direction === "asc" ? asc : desc;
    const rows = await db
      .select({
        id: retailStockCountSessions.id,
        code: retailStockCountSessions.code,
        status: retailStockCountSessions.status,
        locationId: retailStockCountSessions.locationId,
        locationName: locations.name,
        lineCount: retailStockCountSessions.lineCount,
        countedLineCount: retailStockCountSessions.countedLineCount,
        uncountedLineCount: retailStockCountSessions.uncountedLineCount,
        varianceLineCount: retailStockCountSessions.varianceLineCount,
        unexpectedLineCount: retailStockCountSessions.unexpectedLineCount,
        recountLineCount: retailStockCountSessions.recountLineCount,
        expectedQuantityTotal: retailStockCountSessions.expectedQuantityTotal,
        countedQuantityTotal: retailStockCountSessions.countedQuantityTotal,
        varianceQuantityTotal: retailStockCountSessions.varianceQuantityTotal,
        varianceValueTotal: retailStockCountSessions.varianceValueTotal,
        createdAt: retailStockCountSessions.createdAt,
        snapshotAt: retailStockCountSessions.snapshotAt,
        finalizedAt: retailStockCountSessions.finalizedAt,
        canceledAt: retailStockCountSessions.canceledAt,
        notes: retailStockCountSessions.notes,
      })
      .from(retailStockCountSessions)
      .leftJoin(locations, locationJoin)
      .where(where)
      .orderBy(
        ...(order
          ? [direction(order), desc(retailStockCountSessions.id)]
          : [desc(retailStockCountSessions.createdAt), desc(retailStockCountSessions.id)])
      )
      .limit(input.pageSize)
      .offset((page - 1) * input.pageSize);
    const items = rows.map((row) => ({
      ...row,
      expectedQuantityTotal: toNumber(row.expectedQuantityTotal),
      countedQuantityTotal: toNumber(row.countedQuantityTotal),
      varianceQuantityTotal: toNumber(row.varianceQuantityTotal),
      varianceValueTotal: toNumber(row.varianceValueTotal),
    }));
    const [summary] = await db
      .select({
        sessionCount: count(),
        finalizedCount: count(sql`CASE WHEN ${retailStockCountSessions.status} = 'finalized' THEN 1 END`),
        varianceQuantityTotal: sum(retailStockCountSessions.varianceQuantityTotal),
        varianceValueTotal: sum(retailStockCountSessions.varianceValueTotal),
      })
      .from(retailStockCountSessions)
      .where(base);
    return {
      items,
      total,
      page,
      pageSize: input.pageSize,
      totalPages,
      summary: {
        sessionCount: Number(summary?.sessionCount ?? 0),
        finalizedCount: Number(summary?.finalizedCount ?? 0),
        varianceQuantityTotal: toNumber(summary?.varianceQuantityTotal),
        varianceValueTotal: toNumber(summary?.varianceValueTotal),
      },
    };
  };
  return await readTotal();
}

export async function listRetailStockCountSessions(companyId: number, filters: RetailStockCountFilters = {}) {
  const limit = Math.min(Math.max(filters.limit ?? 50, 1), 200);
  const rows = await db
    .select({
      id: retailStockCountSessions.id,
      code: retailStockCountSessions.code,
      status: retailStockCountSessions.status,
      locationId: retailStockCountSessions.locationId,
      locationName: locations.name,
      lineCount: retailStockCountSessions.lineCount,
      countedLineCount: retailStockCountSessions.countedLineCount,
      uncountedLineCount: retailStockCountSessions.uncountedLineCount,
      varianceLineCount: retailStockCountSessions.varianceLineCount,
      unexpectedLineCount: retailStockCountSessions.unexpectedLineCount,
      recountLineCount: retailStockCountSessions.recountLineCount,
      expectedQuantityTotal: retailStockCountSessions.expectedQuantityTotal,
      countedQuantityTotal: retailStockCountSessions.countedQuantityTotal,
      varianceQuantityTotal: retailStockCountSessions.varianceQuantityTotal,
      varianceValueTotal: retailStockCountSessions.varianceValueTotal,
      createdAt: retailStockCountSessions.createdAt,
      snapshotAt: retailStockCountSessions.snapshotAt,
      finalizedAt: retailStockCountSessions.finalizedAt,
      canceledAt: retailStockCountSessions.canceledAt,
      notes: retailStockCountSessions.notes,
    })
    .from(retailStockCountSessions)
    .leftJoin(locations, eq(locations.id, retailStockCountSessions.locationId))
    .where(
      and(
        eq(retailStockCountSessions.companyId, companyId),
        filters.locationId ? eq(retailStockCountSessions.locationId, filters.locationId) : undefined,
        filters.allowedLocationIds
          ? inArray(retailStockCountSessions.locationId, filters.allowedLocationIds)
          : undefined,
        filters.status ? eq(retailStockCountSessions.status, filters.status) : undefined,
        filters.from ? sql`${retailStockCountSessions.createdAt} >= ${filters.from}` : undefined,
        filters.to ? sql`${retailStockCountSessions.createdAt} < ${filters.to}` : undefined
      )
    )
    .orderBy(desc(retailStockCountSessions.createdAt))
    .limit(limit);
  return rows.map((row) => ({
    ...row,
    expectedQuantityTotal: toNumber(row.expectedQuantityTotal),
    countedQuantityTotal: toNumber(row.countedQuantityTotal),
    varianceQuantityTotal: toNumber(row.varianceQuantityTotal),
    varianceValueTotal: toNumber(row.varianceValueTotal),
  }));
}
