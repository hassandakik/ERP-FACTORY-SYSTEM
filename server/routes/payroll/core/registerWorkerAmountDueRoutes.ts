// Extracted from ./reads.ts
import type { Express, Request, Response } from "express";
import { parseOptionalId } from "../../../lib/parseId";
import { sendHttpError } from "../../../lib/httpHandlers";
import { logger } from "../../../lib/logger";
import { getClientDate } from "../../../lib/dateUtils";
import { requireAuth } from "../../../auth";
import { loadWorkerPayInputs } from "../../../services/payroll/loadWorkerPayInputs";
import { MoneyDecimal, toMoney } from "../../../lib/money";
import { getFactoryCompanyId } from "./_helpers";
import { computeWorkerPayAmounts } from "./workerPayAmounts";
import { sendNoCompanySelected } from "../../../lib/noCompanySelected";

export function registerWorkerAmountDueRoutes(app: Express) {
  // GET /api/factory/workers/amount-due
  app.get("/api/factory/workers/amount-due", requireAuth, async (req: Request, res: Response) => {
    try {
      const companyId = req.query.companyId ? parseOptionalId(req.query.companyId) : getFactoryCompanyId(req);
      if (!companyId) return sendNoCompanySelected(res);

      const todayStr = getClientDate(req);
      const workers = await loadWorkerPayInputs(companyId, todayStr);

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
        const { periodStart, lastPaidThrough, attendance } = worker;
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
            lastPaidThrough,
          };
          continue;
        }

        // Use the exact same inputs and cent rounding as the default payroll
        // preview, for this worker's unpaid period through today.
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
          advanceBalance: toMoney(worker.advanceBalance),
          advanceOverride: null,
          pendingDeductions: toMoney(worker.pendingDeductions),
        });
        const absenceDays = attendance.reduce(
          (sum, row) => sum + (row.status === "Absent" ? row.count : row.status === "Half Day" ? row.count / 2 : 0),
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
          lastPaidThrough,
        };
      }

      res.json(result);
    } catch (err: unknown) {
      logger.error("GET /api/factory/workers/amount-due error", { error: err });
      sendHttpError(res, err);
    }
  });
}
