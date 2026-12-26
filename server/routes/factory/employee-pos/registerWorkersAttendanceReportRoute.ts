// Extracted from ./employeeAttendanceRoutes.ts to keep that module under the source-size cap.
import { resolveActiveCompanyId } from "../../helpers/resolveActiveCompanyId";
import { sendNoCompanySelected } from "../../../lib/noCompanySelected";
import { getErrorMessage } from "../../../lib/httpHandlers";
import { logger } from "../../../lib/logger";
import type { Express, Request, Response } from "express";
import { requireAuth } from "../../../auth";
import { resultRows } from "../../../lib/queryResult";
import {
  type AttendanceReportPayrollRecord,
  reconcileAttendanceReportSalary,
} from "../../../services/payroll/attendanceReportSalary";
import {
  type PayrollReconciliationRecord,
  reconcilePeriodPayrolls,
} from "../../../services/payroll/periodPayrollReconciliation";
import { buildWorkersAttendanceReport } from "./buildWorkersAttendanceReport";

export function registerWorkersAttendanceReportRoute(app: Express) {
  // ─── Monthly Attendance Report ───────────────────────────────────────────────
  // GET /api/factory/workers/attendance-report?startDate=YYYY-MM-DD&endDate=YYYY-MM-DD
  // Also supports legacy ?year=YYYY&month=M params.
  // Returns active workers plus inactive workers with payroll records for the selected period.
  app.get("/api/factory/workers/attendance-report", requireAuth, async (req: Request, res: Response) => {
    try {
      const companyId = resolveActiveCompanyId(req);
      if (!companyId) return sendNoCompanySelected(res);

      const DAY_ABBR = ["Su", "Mo", "Tu", "We", "Th", "Fr", "Sa"];

      let startDate: string;
      let endDate: string;
      if (req.query.startDate !== undefined || req.query.endDate !== undefined) {
        const dates = requestedDates(req);
        if (!dates) return res.status(400).json({ message: "Invalid date format, use YYYY-MM-DD" });
        startDate = dates.startDate;
        endDate = dates.endDate;
      } else {
        const requestedYear = req.query.year;
        const requestedMonth = req.query.month;
        const hasInvalidYearMonth = () =>
          (requestedYear !== undefined && (typeof requestedYear !== "string" || !/^\d{4}$/.test(requestedYear))) ||
          (requestedMonth !== undefined && (typeof requestedMonth !== "string" || !/^\d{1,2}$/.test(requestedMonth)));
        if (hasInvalidYearMonth()) {
          return res.status(400).json({ message: "Invalid year or month" });
        }
        const resolveYear = () => (requestedYear === undefined ? new Date().getFullYear() : Number(requestedYear));
        const year = resolveYear();
        const resolveMonth = () => (requestedMonth === undefined ? new Date().getMonth() + 1 : Number(requestedMonth));
        const month = resolveMonth();
        if (!Number.isInteger(year) || !Number.isInteger(month) || month < 1 || month > 12) {
          return res.status(400).json({ message: "Invalid year or month" });
        }
        const daysInMonth = new Date(year, month, 0).getDate();
        startDate = `${year}-${String(month).padStart(2, "0")}-01`;
        endDate = `${year}-${String(month).padStart(2, "0")}-${String(daysInMonth).padStart(2, "0")}`;
      }
      const workersAttendanceReport = await buildWorkersAttendanceReport(
        startDate,
        endDate,
        res,
        DAY_ABBR,
        companyId,
        req
      );
      if (workersAttendanceReport.done) return workersAttendanceReport.value;
      const { dates, workers, reportWorkerIds, workerAttMap, dailySummary, payrollRows } = workersAttendanceReport;
      const { payrollByWorker, reconciliationRecords } = indexPayroll(reportWorkerIds, payrollRows);

      let totalPresent = 0;
      let totalAbsent = 0;

      const workerResults = workers.map((w) => {
        const dayMap = workerAttMap.get(w.id) || new Map<string, string>();
        const attendance: Record<string, string> = {};
        for (const [d, s] of dayMap) attendance[d] = s;

        let presentCount = 0;
        let absentCount = 0;
        for (const s of dayMap.values()) {
          if (s === "Present") presentCount++;
          else if (s === "Absent") absentCount++;
        }
        totalPresent += presentCount;
        totalAbsent += absentCount;
        const recordedCount = presentCount + absentCount;
        const attendancePct = recordedCount > 0 ? Math.round((presentCount / recordedCount) * 100) : null;
        const buildReconcileAttendanceReportSalaryInput = () => ({
          startDate,
          endDate,
          salaryType: w.salaryType ?? "Monthly",
          baseSalary: w.baseSalary ?? "0",
          transportAllowance: w.transportAllowance ?? "0",
          attendance,
          payrolls: payrollByWorker.get(w.id) ?? [],
        });
        const salary = reconcileAttendanceReportSalary(buildReconcileAttendanceReportSalaryInput());

        return {
          id: w.id,
          employeeCode: w.employeeCode,
          fullName: w.fullName,
          active: w.active,
          attendance,
          presentCount,
          absentCount,
          recordedCount,
          attendancePct,
          baseSalary: w.baseSalary ?? "0",
          salaryType: w.salaryType ?? "Monthly",
          transportAllowance: w.transportAllowance ?? "0",
          ...salary,
        };
      });

      res.json({
        startDate,
        endDate,
        dates,
        workers: workerResults,
        payrollReconciliation: reconcilePeriodPayrolls(reconciliationRecords, startDate, endDate),
        dailySummary,
        totals: {
          workers: workers.length,
          activeWorkers: workers.filter((w) => w.active).length,
          inactiveWorkers: workers.filter((w) => !w.active).length,
          presentDays: totalPresent,
          absentDays: totalAbsent,
          totalPossibleDays: workers.length * dates.length,
        },
      });
    } catch (error: unknown) {
      logger.error("Attendance report error:", { error: error });
      res.status(500).json({ message: getErrorMessage(error) });
    }
  });
}

type AttendanceData = Extract<Awaited<ReturnType<typeof buildWorkersAttendanceReport>>, { done: false }>;
function indexPayroll(reportWorkerIds: AttendanceData["reportWorkerIds"], payrollRows: AttendanceData["payrollRows"]) {
  const payrollByWorker = new Map<number, AttendanceReportPayrollRecord[]>();
  const reconciliationRecords: PayrollReconciliationRecord[] = [];
  for (const row of resultRows<{
    id: number;
    workerId: number;
    periodStart: string;
    periodEnd: string;
    status: string;
    netSalary: string | null;
    advances: string | null;
    workerActive: boolean;
    hasDaybookPayment: boolean;
  }>(payrollRows)) {
    const workerId = Number(row.workerId);
    reconciliationRecords.push({
      id: Number(row.id),
      workerId,
      workerActive: row.workerActive,
      status: row.status,
      periodStart: row.periodStart,
      periodEnd: row.periodEnd,
      netSalary: row.netSalary ?? "0",
      advances: row.advances ?? "0",
      hasDaybookPayment: row.hasDaybookPayment,
    });
    // The report includes inactive workers with payroll activity in this
    // period, but never workers outside the selected company/pay window.
    if (!reportWorkerIds.has(workerId)) continue;
    const matching = payrollByWorker.get(workerId) ?? [];
    matching.push({
      id: Number(row.id),
      workerId,
      periodStart: row.periodStart,
      periodEnd: row.periodEnd,
      status: row.status,
      netSalary: row.netSalary ?? "0",
      advances: row.advances ?? "0",
    });
    payrollByWorker.set(workerId, matching);
  }

  return { payrollByWorker, reconciliationRecords };
}

function requestedDates(req: Request) {
  const requestedStart = req.query.startDate;
  const requestedEnd = req.query.endDate;
  if (
    typeof requestedStart !== "string" ||
    typeof requestedEnd !== "string" ||
    !/^\d{4}-\d{2}-\d{2}$/.test(requestedStart) ||
    !/^\d{4}-\d{2}-\d{2}$/.test(requestedEnd)
  ) {
    return null;
  }
  return { startDate: requestedStart, endDate: requestedEnd };
}
