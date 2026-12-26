/**
 * factoryPayrollRoutes: FactoryPayrollRead endpoints.
 *
 * Production-bonus proposals are refreshed only for DRAFT payroll periods.
 * APPROVED/PAID payrolls are read-only historical records and are never given
 * newly-created bonus proposals retroactively.
 */
import type { SQL } from "drizzle-orm";
import { resolveActiveCompanyId } from "../helpers/resolveActiveCompanyId";
import type { Database } from "../../db";
import type { Express, Request, Response, RequestHandler } from "express";
import { sendHttpError } from "../../lib/httpHandlers";
import { logger } from "../../lib/logger";
import { parseId } from "../../lib/parseId";
import { eq, and, asc, gte, lte, desc } from "drizzle-orm";
import { factoryWorkers, factoryPayrolls, ledgerAccounts, type FactoryPayroll } from "@shared/schema";

import {
  getPayrollBonusReadState,
  type PayrollBonusReadState,
} from "../../services/payroll/productionBonusPayrollServiceHelpers";

import { refreshDraftPayrollBonuses } from "../../services/payroll/refreshDraftPayrollBonuses";
import { sendNoCompanySelected } from "../../lib/noCompanySelected";
import { sendBoundedList } from "../../lib/sqlListPage";

const emptyTotals = () => ({
  approved: 0,
  pending: 0,
  rejected: 0,
  totalSuggested: 0,
  pendingCount: 0,
  approvedCount: 0,
  rejectedCount: 0,
});

function payrollBonusSummary<T extends Pick<FactoryPayroll, "bonuses" | "netSalary">>(
  row: T,
  state: PayrollBonusReadState | undefined
) {
  const payroll = { ...row, ...state?.payroll };
  const production = state?.production ?? emptyTotals();
  return {
    ...payroll,
    productionBonus: production.approved.toFixed(2),
    pendingProductionBonus: production.pending.toFixed(2),
    rejectedProductionBonus: production.rejected.toFixed(2),
    suggestedProductionBonus: production.totalSuggested.toFixed(2),
    otherBonuses: Math.max(0, Number(payroll.bonuses ?? 0) - production.approved).toFixed(2),
  };
}

function payrollList(db: Database, companyIdNum: number, scope: SQL | undefined) {
  return {
    count: () => db.$count(factoryPayrolls, scope),
    rows: async (limit: number, offset: number) => {
      const results = await db
        .select({
          payroll: factoryPayrolls,
          workerName: factoryWorkers.fullName,
          workerCode: factoryWorkers.employeeCode,
          workerPosition: factoryWorkers.position,
          workerSalaryType: factoryWorkers.salaryType,
          workerDepartment: factoryWorkers.department,
        })
        .from(factoryPayrolls)
        .leftJoin(factoryWorkers, eq(factoryPayrolls.workerId, factoryWorkers.id))
        .where(scope)
        .orderBy(asc(factoryWorkers.fullName), desc(factoryPayrolls.periodStart), desc(factoryPayrolls.id))
        .limit(limit)
        .offset(offset);

      await refreshDraftPayrollBonuses(
        db,
        companyIdNum,
        results.map((row) => row.payroll)
      );

      const payrollIds = results.map((row) => row.payroll.id);
      const readStates = await getPayrollBonusReadState(db, companyIdNum, payrollIds);
      return results.map((r) => {
        const state = readStates.get(r.payroll.id);
        const payroll = { ...r.payroll, ...state?.payroll };
        const production = state?.production ?? emptyTotals();
        const totalBonuses = Number(payroll.bonuses ?? 0);
        return {
          ...payroll,
          workerName: r.workerName,
          workerCode: r.workerCode,
          workerPosition: r.workerPosition,
          workerSalaryType: r.workerSalaryType,
          workerDepartment: r.workerDepartment,
          productionBonus: production.approved.toFixed(2),
          pendingProductionBonus: production.pending.toFixed(2),
          rejectedProductionBonus: production.rejected.toFixed(2),
          suggestedProductionBonus: production.totalSuggested.toFixed(2),
          productionBonusPendingCount: production.pendingCount,
          productionBonusApprovedCount: production.approvedCount,
          productionBonusRejectedCount: production.rejectedCount,
          otherBonuses: Math.max(0, totalBonuses - production.approved).toFixed(2),
        };
      });
    },
  };
}

export function registerFactoryPayrollReadRoutes(app: Express, requireAuth: RequestHandler, db: Database) {
  app.get("/api/factory/payroll", requireAuth, async (req: Request, res: Response) => {
    try {
      const { companyId, startDate, endDate, status } = req.query;
      if (!companyId) return res.status(400).json({ message: "companyId is required" });

      const companyIdNum = parseInt(companyId as string, 10);
      if (isNaN(companyIdNum)) return res.status(400).json({ message: "Invalid companyId" });
      const conditions = [eq(factoryPayrolls.companyId, companyIdNum)];
      if (startDate) conditions.push(gte(factoryPayrolls.periodStart, startDate as string));
      if (endDate) conditions.push(lte(factoryPayrolls.periodEnd, endDate as string));
      if (status) conditions.push(eq(factoryPayrolls.status, status as string));

      const scope = and(...conditions);
      await sendBoundedList(req, res, payrollList(db, companyIdNum, scope));
    } catch (error: unknown) {
      logger.error("Error fetching payroll", { error });
      sendHttpError(res, error);
    }
  });

  app.get("/api/factory/payroll/:id/summary", requireAuth, async (req: Request, res: Response) => {
    try {
      const companyId = resolveActiveCompanyId(req);
      if (!companyId) return sendNoCompanySelected(res);
      const id = parseId(req.params.id);
      if (id === null) return res.status(400).json({ message: "Invalid id" });

      const [row] = await db
        .select({
          id: factoryPayrolls.id,
          workerId: factoryPayrolls.workerId,
          periodStart: factoryPayrolls.periodStart,
          periodEnd: factoryPayrolls.periodEnd,
          baseSalary: factoryPayrolls.baseSalary,
          baleEarnings: factoryPayrolls.baleEarnings,
          kgEarnings: factoryPayrolls.kgEarnings,
          overtimePay: factoryPayrolls.overtimePay,
          bonuses: factoryPayrolls.bonuses,
          transport: factoryPayrolls.transport,
          deductions: factoryPayrolls.deductions,
          advances: factoryPayrolls.advances,
          netSalary: factoryPayrolls.netSalary,
          balesCount: factoryPayrolls.balesCount,
          kgProcessed: factoryPayrolls.kgProcessed,
          overtimeHours: factoryPayrolls.overtimeHours,
          presentDays: factoryPayrolls.presentDays,
          absentDays: factoryPayrolls.absentDays,
          totalWorkingDays: factoryPayrolls.totalWorkingDays,
          status: factoryPayrolls.status,
          cashAccountId: factoryPayrolls.cashAccountId,
          paidAt: factoryPayrolls.paidAt,
          notes: factoryPayrolls.notes,
          workerName: factoryWorkers.fullName,
          workerCode: factoryWorkers.employeeCode,
          workerPosition: factoryWorkers.position,
          cashAccountName: ledgerAccounts.name,
        })
        .from(factoryPayrolls)
        .leftJoin(factoryWorkers, eq(factoryPayrolls.workerId, factoryWorkers.id))
        .leftJoin(ledgerAccounts, eq(factoryPayrolls.cashAccountId, ledgerAccounts.id))
        .where(and(eq(factoryPayrolls.id, id), eq(factoryPayrolls.companyId, companyId)));

      if (!row) return res.status(404).json({ message: "Payroll not found" });
      await refreshDraftPayrollBonuses(db, companyId, [row]);
      const state = (await getPayrollBonusReadState(db, companyId, [id])).get(id);
      res.json(payrollBonusSummary(row, state));
    } catch (error: unknown) {
      sendHttpError(res, error);
    }
  });
}
