// Extracted from ./registerWorkersAttendanceReportRoute.ts
import { getClientDate } from "../../../lib/dateUtils";
import type { Request, Response } from "express";
import { db } from "../../../db";
import { factoryWorkers } from "@shared/schema";
import { and, eq, or, sql } from "drizzle-orm";
import { sqlArray } from "../../../lib/sqlArray";
import { validateAttendanceReportDateRange } from "@shared/attendanceReportDateRange";
import { resultRows } from "../../../lib/queryResult";

type AttendanceRecord = { workerId: number; date: string; status: string };
type AttendanceWorker = { id: number; active: boolean | null; contractEndDate: string | Date | null };
type DailySummary = Record<string, { present: number; absent: number }>;

/** Per-worker attendance map: { workerId → { isoDate → status } }. */
function groupAttendanceByWorker(attRecords: AttendanceRecord[]) {
  const workerAttMap = new Map<number, Map<string, string>>();
  for (const r of attRecords) {
    let byDate = workerAttMap.get(r.workerId);
    if (!byDate) {
      byDate = new Map();
      workerAttMap.set(r.workerId, byDate);
    }
    byDate.set(r.date, r.status);
  }
  return workerAttMap;
}

// An inactive worker remains absent from their deactivation date through
// today, including while the worker has not yet been reactivated.
// Reactivation persists these days as real attendance records.
function markInactiveWorkersAbsent(
  workerAttMap: Map<number, Map<string, string>>,
  workers: AttendanceWorker[],
  dates: Array<{ date: string }>,
  today: string
) {
  for (const worker of workers) {
    if (worker.active || !worker.contractEndDate) continue;
    const inactiveFrom = String(worker.contractEndDate).slice(0, 10);
    const dayMap = workerAttMap.get(worker.id) ?? new Map<string, string>();
    for (const { date } of dates) {
      if (date >= inactiveFrom && date <= today) dayMap.set(date, "Absent");
    }
    workerAttMap.set(worker.id, dayMap);
  }
}

/** Daily summary { isoDate → { present, absent } } from the same effective records shown in cells. */
function summarizeDailyAttendance(
  workerAttMap: Map<number, Map<string, string>>,
  dates: Array<{ date: string }>
): DailySummary {
  const effectiveAttendance = [...workerAttMap.entries()].flatMap(([workerId, days]) =>
    [...days.entries()].map(([date, status]) => ({ workerId, date, status }))
  );

  const dailySummary: DailySummary = {};
  for (const { date } of dates) dailySummary[date] = { present: 0, absent: 0 };
  for (const r of effectiveAttendance) {
    if (!dailySummary[r.date]) dailySummary[r.date] = { present: 0, absent: 0 };
    if (r.status === "Present") dailySummary[r.date].present++;
    else if (r.status === "Absent") dailySummary[r.date].absent++;
  }
  return dailySummary;
}

function buildAttendanceMaps({
  attRecords,
  workers,
  dates,
  today,
}: {
  attRecords: AttendanceRecord[];
  workers: AttendanceWorker[];
  dates: Array<{ date: string }>;
  today: string;
}) {
  const workerAttMap = groupAttendanceByWorker(attRecords);
  markInactiveWorkersAbsent(workerAttMap, workers, dates, today);
  const dailySummary = summarizeDailyAttendance(workerAttMap, dates);
  return { workerAttMap, dailySummary };
}

export async function buildWorkersAttendanceReport(
  startDate: string,
  endDate: string,
  res: Response,
  DAY_ABBR: string[],
  companyId: number,
  req: Request
) {
  // Validate before allocating date columns or running any report queries.
  // Editing a native date input can temporarily emit years like 0002,
  // which used to produce multi-decade/century reports over 70 MB.
  const dateRangeError = validateAttendanceReportDateRange(startDate, endDate);
  if (dateRangeError) {
    return {
      done: true as const,
      value: res.status(400).json({
        code: "ATTENDANCE_REPORT_INVALID_RANGE",
        message: dateRangeError,
      }),
    };
  }

  // Use UTC days consistently even across daylight-saving transitions.
  const dates: { date: string; label: string; abbr: string; isWeekend: boolean }[] = [];
  const startMs = Date.parse(`${startDate}T00:00:00Z`);
  const endMs = Date.parse(`${endDate}T00:00:00Z`);
  const multiMonth = startDate.substring(0, 7) !== endDate.substring(0, 7);
  const MONTH_ABBR = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
  for (let ms = startMs; ms <= endMs; ms += 86400000) {
    const d = new Date(ms);
    const iso = d.toISOString().substring(0, 10);
    const dow = d.getUTCDay();
    const dayNum = d.getUTCDate();
    const label = multiMonth ? `${MONTH_ABBR[d.getUTCMonth()]} ${dayNum}` : String(dayNum);
    dates.push({ date: iso, label, abbr: DAY_ABBR[dow], isWeekend: dow === 0 || dow === 6 });
  }

  // Include currently inactive workers ONLY when they have a payroll for
  // the requested period. This retains genuine former-worker wages while
  // avoiding phantom salary estimates for terminated workers with no pay.
  const workers = await db
    .select({
      id: factoryWorkers.id,
      employeeCode: factoryWorkers.employeeCode,
      fullName: factoryWorkers.fullName,
      active: factoryWorkers.active,
      contractEndDate: factoryWorkers.contractEndDate,
      baseSalary: factoryWorkers.baseSalary,
      salaryType: factoryWorkers.salaryType,
      transportAllowance: factoryWorkers.transportAllowance,
    })
    .from(factoryWorkers)
    .where(
      and(
        eq(factoryWorkers.companyId, companyId),
        or(
          eq(factoryWorkers.active, true),
          sql`EXISTS (
                SELECT 1 FROM factory_payrolls historical_payroll
                WHERE historical_payroll.company_id = ${companyId}
                  AND historical_payroll.worker_id = ${factoryWorkers.id}
                  AND historical_payroll.period_start >= ${startDate}::date
                  AND historical_payroll.period_end <= ${endDate}::date
              )`
        )
      )
    )
    .orderBy(factoryWorkers.fullName);

  if (workers.length === 0) {
    return {
      done: true as const,
      value: res.json({
        startDate,
        endDate,
        dates,
        workers: [],
        dailySummary: {},
        totals: { workers: 0, presentDays: 0, absentDays: 0, totalPossibleDays: 0 },
      }),
    };
  }

  const workerIds = workers.map((w) => w.id);
  const reportWorkerIds = new Set(workerIds);

  // Attendance rows for this date range
  const attRows = await db.execute(
    sql`SELECT worker_id AS "workerId",
                   attendance_date::date AS date,
                   status
            FROM factory_attendance
            WHERE company_id = ${companyId}
              AND attendance_date::date >= ${startDate}::date
              AND attendance_date::date <= ${endDate}::date
              AND worker_id = ANY(${sqlArray(workerIds)})
            ORDER BY attendance_date`
  );
  const attRecords: { workerId: number; date: string; status: string }[] = resultRows<{
    workerId: number;
    date: string;
    status: string;
  }>(attRows).map((r) => ({
    workerId: Number(r.workerId),
    date: typeof r.date === "string" ? r.date.substring(0, 10) : new Date(r.date).toISOString().substring(0, 10),
    status: r.status,
  }));

  const { workerAttMap, dailySummary } = buildAttendanceMaps({
    attRecords,
    workers,
    dates,
    today: getClientDate(req),
  });

  // Reconcile against stored payroll entitlements and settlements instead of
  // comparing today's attendance estimate to only cash net_salary. Only
  // payroll periods wholly within the selected range are eligible; the
  // reconciliation helper removes overlapping partial payrolls per worker.
  const payrollRows = await db.execute(
    sql`SELECT p.id, p.worker_id AS "workerId",
                   p.period_start::text AS "periodStart",
                   p.period_end::text AS "periodEnd",
                   p.status, p.net_salary AS "netSalary", p.advances,
                   COALESCE(w.active, false) AS "workerActive",
                   EXISTS (
                     SELECT 1
                     FROM factory_daybook_entries d
                     WHERE d.company_id = p.company_id
                       AND d.reference_id = p.id
                       AND d.reference_table = 'factory_payrolls'
                       AND d.tx_type = 'PAYROLL_PAYMENT'
                   ) AS "hasDaybookPayment"
            FROM factory_payrolls p
            LEFT JOIN factory_workers w
              ON w.id = p.worker_id AND w.company_id = p.company_id
            WHERE p.company_id = ${companyId}
              AND p.period_start >= ${startDate}::date
              AND p.period_end <= ${endDate}::date`
  );
  return { done: false as const, dates, workers, reportWorkerIds, workerAttMap, dailySummary, payrollRows };
}
