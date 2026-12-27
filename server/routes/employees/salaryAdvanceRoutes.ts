import type { SQL } from "drizzle-orm";
import type { Express } from "express";
import { and, count, desc, eq, sql } from "drizzle-orm";

import { requireAuth, requireNonPOS } from "../../auth";
import { db } from "../../db";
import { getErrorMessage, sendHttpError } from "../../lib/httpHandlers";
import { HttpError } from "../../lib/httpError";
import { validateRequest, validatedInput } from "../../lib/validateRequest";
import { storage } from "../../storage";
import { employees, salaryAdvanceDeductions, salaryAdvances } from "@shared/schema";
import { toMoney } from "../../lib/money";
import { registerSalaryAdvanceWriteRoutes } from "./registerSalaryAdvanceWriteRoutes";
import { reconcileSalaryAdvanceBalances } from "../../services/employees/salaryAdvanceReconcile";
import { recordManualAdvanceDeductionTx } from "../../services/payroll/salaryAdvanceManualDeduction";
import { sendVoucherCorrectionRefusal } from "../../services/accounting/voucherCorrection";
import {
  deleteSalaryAdvanceInput,
  reconcileSalaryAdvancesInput,
  salaryAdvanceDeductionInput,
} from "./salaryAdvanceRoutesSchemas";
import { sendNoCompanySelected } from "../../lib/noCompanySelected";
import { sendBoundedList } from "../../lib/sqlListPage";

function advanceDeductionList(scope: SQL | undefined) {
  return {
    rows: async (limit: number, offset: number) => {
      const rows = await db
        .select({
          id: salaryAdvanceDeductions.id,
          salaryAdvanceId: salaryAdvanceDeductions.salaryAdvanceId,
          payrollMonth: salaryAdvanceDeductions.payrollMonth,
          deductionAmount: salaryAdvanceDeductions.deductionAmount,
          createdAt: salaryAdvanceDeductions.createdAt,
          advanceDate: salaryAdvances.advanceDate,
          advanceAmount: salaryAdvances.amount,
          advanceRemaining: salaryAdvances.remainingBalance,
          employeeId: salaryAdvances.employeeId,
          employeeFirstName: employees.firstName,
          employeeLastName: employees.lastName,
        })
        .from(salaryAdvanceDeductions)
        .innerJoin(salaryAdvances, eq(salaryAdvanceDeductions.salaryAdvanceId, salaryAdvances.id))
        .innerJoin(employees, eq(salaryAdvances.employeeId, employees.id))
        .where(scope)
        .orderBy(sql`${salaryAdvanceDeductions.createdAt} DESC`, desc(salaryAdvanceDeductions.id))
        .limit(limit)
        .offset(offset);
      return rows.map((row) => ({ ...row, workerName: `${row.employeeFirstName} ${row.employeeLastName}`.trim() }));
    },
    count: async () =>
      (
        await db
          .select({ total: count() })
          .from(salaryAdvanceDeductions)
          .innerJoin(salaryAdvances, eq(salaryAdvanceDeductions.salaryAdvanceId, salaryAdvances.id))
          .innerJoin(employees, eq(salaryAdvances.employeeId, employees.id))
          .where(scope)
      )[0]?.total ?? 0,
  };
}

export function registerSalaryAdvanceRoutes(app: Express): void {
  app.get("/api/salary-advances", requireAuth, requireNonPOS, async (req, res) => {
    try {
      const companyId = req.session.currentCompanyId;
      if (!companyId) return sendNoCompanySelected(res);
      res.json(await storage.getAllSalaryAdvances(companyId));
    } catch (error: unknown) {
      sendHttpError(res, error);
    }
  });

  app.get("/api/salary-advances/employee/:employeeId", requireAuth, requireNonPOS, async (req, res) => {
    try {
      const companyId = req.session.currentCompanyId;
      if (!companyId) return sendNoCompanySelected(res);
      const employeeId = parseInt(req.params.employeeId);
      if (isNaN(employeeId)) return res.status(400).json({ message: "Invalid employee ID" });
      // Only the active company's advances: any employee id used to return that
      // employee's advances whatever company they belonged to.
      res.json(await storage.getSalaryAdvancesByEmployee(employeeId, companyId));
    } catch (error: unknown) {
      sendHttpError(res, error);
    }
  });

  registerSalaryAdvanceWriteRoutes(app);

  app.post(
    "/api/salary-advances/:id/deduction",
    requireAuth,
    requireNonPOS,
    validateRequest(salaryAdvanceDeductionInput),
    async (req, res) => {
      try {
        const companyId = req.session.currentCompanyId;
        if (!companyId) return sendNoCompanySelected(res);
        const { params, body: parsed } = validatedInput(req, salaryAdvanceDeductionInput);
        const advanceId = params.id;
        const result = await db.transaction(async (tx) => {
          // Keep deduction and worker corrections serializable on the advance row.
          await tx.execute(sql`SELECT id FROM salary_advances
          WHERE id = ${advanceId} AND company_id = ${companyId} FOR UPDATE`);
          const [advance] = await tx
            .select()
            .from(salaryAdvances)
            .where(and(eq(salaryAdvances.id, advanceId), eq(salaryAdvances.companyId, companyId)));
          if (!advance) throw new HttpError(404, "Salary advance not found");
          if (advance.fullyPaid) throw new HttpError(400, "Salary advance is already fully paid");

          const deductionAmount = toMoney(parsed.deductionAmount);
          const remainingBalance = toMoney(advance.remainingBalance);
          if (deductionAmount.greaterThan(remainingBalance)) {
            throw new HttpError(400, `Deduction amount cannot exceed remaining balance of ${remainingBalance}`);
          }
          const { newRemainingBalance, fullyPaid } = await recordManualAdvanceDeductionTx(tx, {
            companyId,
            advanceId,
            employeeId: advance.employeeId,
            payrollMonth: parsed.payrollMonth,
            deductionAmount: parsed.deductionAmount,
            remainingBalance,
            deducted: deductionAmount,
            linkedBy: String(req.session.userId ?? req.session.username ?? "user"),
          });
          return {
            message: "Deduction recorded successfully",
            newRemainingBalance: newRemainingBalance.toFixed(2),
            fullyPaid,
          };
        });
        res.json(result);
      } catch (error: unknown) {
        res.status(error instanceof HttpError ? error.statusCode : 400).json({ message: getErrorMessage(error) });
      }
    }
  );

  app.delete(
    "/api/salary-advances/:id",
    requireAuth,
    requireNonPOS,
    validateRequest(deleteSalaryAdvanceInput),
    async (req, res) => {
      try {
        const companyId = req.session.currentCompanyId;
        if (!companyId) return sendNoCompanySelected(res);
        const advanceId = parseInt(req.params.id);
        if (isNaN(advanceId)) return res.status(400).json({ message: "Invalid salary advance ID" });
        const advance = await storage.getSalaryAdvanceById(advanceId);
        if (!advance) return res.status(404).json({ message: "Salary advance not found" });
        if (advance.companyId !== companyId) {
          return res.status(403).json({ message: "Salary advance belongs to a different company" });
        }
        await storage.deleteSalaryAdvance(advanceId);
        res.json({ message: "Salary advance deleted successfully" });
      } catch (error: unknown) {
        sendHttpError(res, error);
      }
    }
  );

  app.post(
    "/api/salary-advances/reconcile",
    requireAuth,
    requireNonPOS,
    validateRequest(reconcileSalaryAdvancesInput),
    async (req, res) => {
      try {
        const companyId = req.session.currentCompanyId;
        if (!companyId) return sendNoCompanySelected(res);
        const fixed = await reconcileSalaryAdvanceBalances(companyId);
        res.json({ message: `Reconciliation complete. ${fixed} advance(s) corrected.`, fixed });
      } catch (error: unknown) {
        if (sendVoucherCorrectionRefusal(res, error)) return;
        sendHttpError(res, error);
      }
    }
  );

  app.get("/api/salary-advance-deductions", requireAuth, requireNonPOS, async (req, res) => {
    try {
      const companyId = req.session.currentCompanyId;
      if (!companyId) return sendNoCompanySelected(res);
      const scope = eq(salaryAdvances.companyId, companyId);
      await sendBoundedList(req, res, advanceDeductionList(scope));
    } catch (error: unknown) {
      sendHttpError(res, error);
    }
  });
}
