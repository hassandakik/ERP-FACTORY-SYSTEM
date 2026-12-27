import { sql } from "drizzle-orm";
import { db } from "../../../db";
import { BONUS_CATEGORY_COUNTED_BALE_STATUSES } from "../productionBonusCategoryCapture";
import { resultRows } from "../../../lib/queryResult";
import { sqlArray } from "../../../lib/sqlArray";
import {
  addIsoDays,
  parseWorkerIds,
  type PeriodType,
  type TrackingPage,
  type TrackingStatus,
} from "../../../routes/factory/staff-tracking/factoryStaffTrackingValueHelpers";

export const PAGE_TYPES = new Set<TrackingPage>(["production", "attendance"]);
export const PERIOD_TYPES = new Set<PeriodType>(["daily", "weekly", "monthly"]);
export const STATUSES = new Set<TrackingStatus>(["Present", "Absent", "New"]);
export const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;
export const COUNTED_PRODUCTION_BALE_STATUSES = BONUS_CATEGORY_COUNTED_BALE_STATUSES;

export const STAFF_TRACKING_HIDDEN_TAB_KEYS: Record<TrackingPage, string> = {
  production: "hide_tab_stockentry_production_targets",
  attendance: "hide_tab_workers_attendance",
};

export async function loadWorkerGroupNames(companyId: number): Promise<Map<number, string[]>> {
  const result = await db.execute(sql`
    SELECT name, worker_ids AS "workerIds"
    FROM factory_worker_categories
    WHERE company_id = ${companyId}
    ORDER BY id
  `);
  const groups = resultRows(result) as Array<{ name: string; workerIds: unknown }>;
  const workerGroupNames = new Map<number, string[]>();

  for (const group of groups) {
    for (const workerId of parseWorkerIds(group.workerIds)) {
      const names = workerGroupNames.get(workerId) ?? [];
      if (!names.includes(group.name)) names.push(group.name);
      workerGroupNames.set(workerId, names);
    }
  }

  return workerGroupNames;
}

export async function loadClosure(
  companyId: number,
  page: TrackingPage,
  periodType: PeriodType,
  periodStart: string,
  periodEnd: string
): Promise<{ endedAt: Date | string } | null> {
  const result = await db.execute(sql`
    SELECT ended_at AS "endedAt"
    FROM factory_staff_tracking_period_closures
    WHERE company_id = ${companyId}
      AND page_type = ${page}
      AND period_type = ${periodType}
      AND period_start = ${periodStart}
      AND period_end = ${periodEnd}
    LIMIT 1
  `);
  const rows = resultRows(result) as Array<{ endedAt: Date | string }>;
  return rows[0] ?? null;
}

export async function loadPreviousDailyCarry(
  companyId: number,
  periodStart: string
): Promise<{ date: string; endedAt: Date | string } | null> {
  const previousDate = addIsoDays(periodStart, -1);
  const closure = await loadClosure(companyId, "production", "daily", previousDate, previousDate);
  return closure ? { date: previousDate, endedAt: closure.endedAt } : null;
}

export async function loadProducedByWorker(
  companyId: number,
  periodStart: string,
  periodEnd: string,
  workerIds: number[],
  carryFrom: { date: string; endedAt: Date | string } | null = null
): Promise<Map<number, number>> {
  const producedByWorker = new Map<number, number>();
  if (workerIds.length === 0) return producedByWorker;

  const dateCondition = carryFrom
    ? sql`(
        (stock_entry_date >= ${periodStart} AND stock_entry_date <= ${periodEnd})
        OR (
          stock_entry_date = ${carryFrom.date}
          AND COALESCE(finalized_at, created_at) > ${carryFrom.endedAt}
        )
      )`
    : sql`stock_entry_date >= ${periodStart} AND stock_entry_date <= ${periodEnd}`;

  const productionResult = await db.execute(sql`
    SELECT finalized_by AS "workerId", COUNT(*)::integer AS "producedBales"
    FROM factory_bales
    WHERE company_id = ${companyId}
      AND ${dateCondition}
      -- Implied by the dates above; this form is indexed.
      AND COALESCE(stock_entry_date, created_at::date) BETWEEN ${carryFrom?.date ?? periodStart} AND ${periodEnd}
      AND finalized_by = ANY(${sqlArray(workerIds)})
      AND status IN (${sql.join(
        COUNTED_PRODUCTION_BALE_STATUSES.map((status) => sql`${status}`),
        sql`, `
      )})
    GROUP BY finalized_by
  `);
  const productionRows = resultRows(productionResult) as Array<{
    workerId: number | string;
    producedBales: number | string;
  }>;
  for (const row of productionRows) {
    producedByWorker.set(Number(row.workerId), Number(row.producedBales) || 0);
  }
  return producedByWorker;
}
