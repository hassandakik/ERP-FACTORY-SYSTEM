// Extracted from ./reads.ts
import type { Express, Request, Response } from "express";
import { parseOptionalId } from "../../../lib/parseId";
import { getErrorMessage } from "../../../lib/httpHandlers";
import { logger } from "../../../lib/logger";
import { getClientDate } from "../../../lib/dateUtils";
import { db } from "../../../db";
import { requireAuth } from "../../../auth";
import { eq, and, desc, gte, lte, inArray } from "drizzle-orm";
import { factoryWorkers, factoryPayrolls, factoryWorkerAdvances, factoryWorkerDeductions, factoryAttendance } from "@shared/schema";
import type Decimal from "decimal.js";
import { MoneyDecimal, toMoney } from "../../../lib/money";
import { getFactoryCompanyId } from "./_helpers";
import { computeWorkerPayAmounts } from "./workerPayAmounts";

export function registerWorkerAmountDueRoutes(app: Express) {
  // GET /api/factory/workers/amount-due
  app.get("/api/factory/workers/amount-due", requireAuth, async (req: Request, res: Response) => {
    try {
      const companyId = req.query.companyId ? parseOptionalId(req.query.companyId) : getFactoryCompanyId(req);
      if (!companyId) return res.status(400).json({ message: "No company selected" });

      const todayStr = getClientDate(req);
      const today = new Date(todayStr + "T00:00:00");
      const pad = (n: number) => String(n).padStart(2, "0");

      const workers = await db
        .select({
          id: factoryWorkers.id,
          baseSalary: factoryWorkers.baseSalary,
          transportAllowance: factoryWorkers.transportAllowance,
          salaryType: factoryWorkers.salaryType,
          payFrequency: factoryWorkers.payFrequency,
          weeklySalary: factoryWorkers.weeklySalary,
          biWeeklySalary: factoryWorkers.biWeeklySalary,
        })
        .from(factoryWorkers)
        .where(and(eq(factoryWorkers.companyId, companyId), eq(factoryWorkers.active, true)));
      if (workers.length === 0) return res.json({});

      const workerIds = workers.map((worker) => worker.id);
      const paidPayrolls = await db
        .select({ workerId: factoryPayrolls.workerId, periodEnd: factoryPayrolls.periodEnd })
        .from(factoryPayrolls)
        .where(
          and(
            eq(factoryPayrolls.companyId, companyId),
            inArray(factoryPayrolls.workerId, workerIds),
            eq(factoryPayrolls.status, "PAID")
          )
        )
        .orderBy(desc(factoryPayrolls.periodEnd));

      const lastPaidEnd: Record<number, string> = {};
      for (const payroll of paidPayrolls)
        if (!lastPaidEnd[payroll.workerId]) lastPaidEnd[payroll.workerId] = payroll.periodEnd;

      const periodStarts: Record<number, string> = {};
      for (const worker of workers) {
        if (lastPaidEnd[worker.id]) {
          const date = new Date(lastPaidEnd[worker.id] + "T00:00:00");
          date.setDate(date.getDate() + 1);
          periodStarts[worker.id] = `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
        } else {
          periodStarts[worker.id] = `${today.getFullYear()}-${pad(today.getMonth() + 1)}-01`;
        }
      }

      const allStarts = Object.values(periodStarts);
      const minPeriodStart = allStarts.length > 0 ? allStarts.reduce((a, b) => (a < b ? a : b)) : todayStr;
      const advanceRows = await db
        .select({ workerId: factoryWorkerAdvances.workerId, remaining: factoryWorkerAdvances.remainingBalance })
        .from(factoryWorkerAdvances)
        .where(
          and(
            eq(factoryWorkerAdvances.companyId, companyId),
            inArray(factoryWorkerAdvances.workerId, workerIds),
            eq(factoryWorkerAdvances.fullyPaid, false),
            eq(factoryWorkerAdvances.repaymentType, "salary_deduction")
          )
        );
      const advanceTotals = new Map<number, Decimal>();
      for (const advance of advanceRows) {
        advanceTotals.set(
          advance.workerId,
          (advanceTotals.get(advance.workerId) ?? new MoneyDecimal(0)).plus(toMoney(advance.remaining))
        );
      }
      // Match Run Payroll: all unapplied one-time deductions, not just deductions dated in this period.
      const deductionRows = await db
        .select({ workerId: factoryWorkerDeductions.workerId, amount: factoryWorkerDeductions.amount })
        .from(factoryWorkerDeductions)
        .where(
          and(
            eq(factoryWorkerDeductions.companyId, companyId),
            inArray(factoryWorkerDeductions.workerId, workerIds),
            eq(factoryWorkerDeductions.applied, false)
          )
        );
      const deductionTotals = new Map<number, Decimal>();
      for (const deduction of deductionRows) {
        deductionTotals.set(
          deduction.workerId,
          (deductionTotals.get(deduction.workerId) ?? new MoneyDecimal(0)).plus(toMoney(deduction.amount))
        );
      }

      const attendanceRows = await db
        .select({
          workerId: factoryAttendance.workerId,
          attendanceDate: factoryAttendance.attendanceDate,
          status: factoryAttendance.status,
        })
        .from(factoryAttendance)
        .where(
          and(
            eq(factoryAttendance.companyId, companyId),
            inArray(factoryAttendance.workerId, workerIds),
            gte(factoryAttendance.attendanceDate, minPeriodStart),
            lte(factoryAttendance.attendanceDate, todayStr)
          )
        );
      const attendanceByWorker: Record<number, Array<{ date: string; status: string | null }>> = {};
      for (const attendance of attendanceRows) {
        if (!attendanceByWorker[attendance.workerId]) attendanceByWorker[attendance.workerId] = [];
        attendanceByWorker[attendance.workerId].push({
          date: attendance.attendanceDate,
          status: attendance.status,
        });
      }

      const result: Record<
        number,
        {
          periodStart: string;
          periodEnd: string;
          base: number;
          transport: number;
          absenceDays: number;
          presentDays: number;
          attendanceRecorded: boolean;
          pendingDeductions: number;
          advanceDeducted: number;
          net: number;
          lastPaidThrough: string | null;
        }
      > = {};

      for (const worker of workers) {
        const periodStart = periodStarts[worker.id];
        if (periodStart > todayStr) {
          result[worker.id] = {
            periodStart,
            periodEnd: todayStr,
            base: 0,
            transport: 0,
            absenceDays: 0,
            presentDays: 0,
            attendanceRecorded: false,
            pendingDeductions: 0,
            advanceDeducted: 0,
            net: 0,
            lastPaidThrough: lastPaidEnd[worker.id] || null,
          };
          continue;
        }

        // Use the exact same inputs and cent rounding as the default payroll
        // preview, for this worker's unpaid period through today.
        const attendance = (attendanceByWorker[worker.id] ?? []).filter(
          (row) => row.date >= periodStart && row.date <= todayStr
        );
        const days = Math.floor((new Date(todayStr).getTime() - new Date(periodStart).getTime()) / 86_400_000) + 1;
        const zero = new MoneyDecimal(0);
        const pay = computeWorkerPayAmounts({
          worker,
          days,
          periodStart,
          periodEnd: todayStr,
          attendance,
          bonus: zero,
          transportOverride: null,
          advanceBalance: advanceTotals.get(worker.id) ?? zero,
          advanceOverride: null,
          pendingDeductions: deductionTotals.get(worker.id) ?? zero,
        });
        const absenceDays = attendance.reduce(
          (sum, row) => sum + (row.status === "Absent" ? 1 : row.status === "Half Day" ? 0.5 : 0),
          0
        );
        result[worker.id] = {
          periodStart,
          periodEnd: todayStr,
          base: pay.base.toNumber(),
          transport: pay.transport.toNumber(),
          absenceDays,
          presentDays: pay.presentDays,
          attendanceRecorded: attendance.length > 0,
          pendingDeductions: pay.pendingDeductions.toNumber(),
          advanceDeducted: pay.advanceDeduction.toNumber(),
          net: pay.net.toNumber(),
          lastPaidThrough: lastPaidEnd[worker.id] || null,
        };
      }

      res.json(result);
    } catch (err: unknown) {
      logger.error("GET /api/factory/workers/amount-due error", { error: err });
      res.status(500).json({ message: getErrorMessage(err) });
    }
  });
}
