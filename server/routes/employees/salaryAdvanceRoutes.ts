import type { Express } from "express";
import { recordDeductionSourceTx } from "../../services/payroll/advanceDeductionSources";
import { and, eq, sql } from "drizzle-orm";

import { requireAuth, requireNonPOS } from "../../auth";
import { db } from "../../db";
import { getErrorMessage } from "../../lib/httpHandlers";
import { HttpError } from "../../lib/httpError";
import { validateRequest, validatedInput } from "../../lib/validateRequest";
import { storage } from "../../storage";
import { employees, salaryAdvanceDeductions, salaryAdvances } from "@shared/schema";
import { toMoney } from "../../lib/money";
import { registerSalaryAdvanceWriteRoutes } from "./registerSalaryAdvanceWriteRoutes";
import { isPaidOff, reconcileSalaryAdvanceBalances } from "./salaryAdvanceReconcile";
import { sendVoucherCorrectionRefusal } from "../../services/accounting/voucherCorrection";
import {
  deleteSalaryAdvanceInput,
  reconcileSalaryAdvancesInput,
  salaryAdvanceDeductionInput,
} from "./salaryAdvanceRoutesSchemas";

export function registerSalaryAdvanceRoutes(app: Express): void {
  app.get("/api/salary-advances", requireAuth, requireNonPOS, async (req, res) => {
    try {
      const companyId = req.session.currentCompanyId;
      if (!companyId) return res.status(400).json({ message: "No company selected" });
      res.json(await storage.getAllSalaryAdvances(companyId));
    } catch (error: unknown) {
      res.status(500).json({ message: getErrorMessage(error) });
    }
  });

  app.get("/api/salary-advances/employee/:employeeId", requireAuth, requireNonPOS, async (req, res) => {
    try {
      const companyId = req.session.currentCompanyId;
      if (!companyId) return res.status(400).json({ message: "No company selected" });
      const employeeId = parseInt(req.params.employeeId);
      if (isNaN(employeeId)) return res.status(400).json({ message: "Invalid employee ID" });
      // Only the active company's advances: any employee id used to return that
      // employee's advances whatever company they belonged to.
      res.json(await storage.getSalaryAdvancesByEmployee(employeeId, companyId));
    } catch (error: unknown) {
      res.status(500).json({ message: getErrorMessage(error) });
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
        if (!companyId) return res.status(400).json({ message: "No company selected" });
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
          const [recorded] = await tx
            .insert(salaryAdvanceDeductions)
            .values({
              salaryAdvanceId: advanceId,
              payrollMonth: parsed.payrollMonth,
              deductionAmount: parsed.deductionAmount,
            })
            .returning({ id: salaryAdvanceDeductions.id });
          await recordDeductionSourceTx(tx, {
            companyId,
            employeeId: advance.employeeId,
            deductionId: recorded.id,
            kind: "manual",
            evidence: "manual salary advance deduction",
            linkedBy: String(req.session.userId ?? req.session.username ?? "user"),
          });
          const newRemainingBalance = remainingBalance.minus(deductionAmount);
          const fullyPaid = isPaidOff(newRemainingBalance);
          await tx
            .update(salaryAdvances)
            .set({
              remainingBalance: newRemainingBalance.toFixed(2),
              fullyPaid,
            })
            .where(and(eq(salaryAdvances.id, advanceId), eq(salaryAdvances.companyId, companyId)));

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
        if (!companyId) return res.status(400).json({ message: "No company selected" });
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
        res.status(500).json({ message: getErrorMessage(error) });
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
        if (!companyId) return res.status(400).json({ message: "No company selected" });
        const fixed = await reconcileSalaryAdvanceBalances(companyId);
        res.json({ message: `Reconciliation complete. ${fixed} advance(s) corrected.`, fixed });
      } catch (error: unknown) {
        if (sendVoucherCorrectionRefusal(res, error)) return;
        res.status(500).json({ message: getErrorMessage(error) });
      }
    }
  );

  app.get("/api/salary-advance-deductions", requireAuth, requireNonPOS, async (req, res) => {
    try {
      const companyId = req.session.currentCompanyId;
      if (!companyId) return res.status(400).json({ message: "No company selected" });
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
        .where(eq(salaryAdvances.companyId, companyId))
        .orderBy(sql`${salaryAdvanceDeductions.createdAt} DESC`);
      res.json(rows.map((row) => ({ ...row, workerName: `${row.employeeFirstName} ${row.employeeLastName}`.trim() })));
    } catch (error: unknown) {
      res.status(500).json({ message: getErrorMessage(error) });
    }
  });
}
