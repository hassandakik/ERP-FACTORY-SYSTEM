/**
 * employeeCrudRoutes: FactoryEmployeeBulkPayroll endpoints.
 *
 * Registered by ./index.ts in the original order; Express resolves
 * first-match, so that order is behaviour.
 */
import { resolveActiveCompanyId } from "../../../helpers/resolveActiveCompanyId";
import type { Express, Request, Response } from "express";
import { sendHttpError } from "../../../../lib/httpHandlers";
import { db } from "../../../../db";
import { requireAuth } from "../../../../auth";
import { ledgerAccounts, employees } from "@shared/schema";
import { eq, and, inArray } from "drizzle-orm";
import { MoneyDecimal, parseMoneyInput, sumMoney } from "../../../../lib/money";
import {
  factoryRequestSourceId,
  factorySessionActor,
  postFactoryVoucherTx,
  type FactoryVoucherLine,
} from "../../../../services/factory/factory-voucher-posting/factoryVoucherPosting";
import { z } from "zod";
import { incrementEmployeePayrollTotalsTx } from "../../../../services/factory/employeeAdvanceRepayment";
import {
  applyAdvanceRecoveriesTx,
  payrollDeductionRecoveryAccountTx,
  planAdvanceRecoveriesTx,
} from "../../../../services/factory/employeeAdvancePosting";
import { emptyQuery, validateRequest, type RequestSchemas } from "../../../../lib/validateRequest";
import { sendNoCompanySelected } from "../../../../lib/noCompanySelected";

const numeric = z.union([z.number(), z.string()]);
const text = z.string().nullable().optional();

// The handler answers its own 400s for missing deposits or date and skips rows
// without an employee or a positive amount, so every field stays optional.
const bulkPayrollInput = {
  query: emptyQuery,
  body: z.strictObject({
    deposits: z
      .array(
        z.strictObject({
          employeeId: numeric.nullable().optional(),
          amount: numeric.nullable().optional(),
          deduction: numeric.nullable().optional(),
        })
      )
      .nullable()
      .optional(),
    date: text,
    notes: text,
    effectiveDate: text,
    // Request identity (client fetch guard, Phase 4 boundary, factoryRequestSourceId).
    clientRequestId: z.string().optional(),
  }),
} satisfies RequestSchemas;

/** A request amount at cents, read as parseFloat reads it; unparsable input is zero, as it always was here. */
const requestCents = (value: unknown) => (parseMoneyInput(value) ?? new MoneyDecimal(0)).toDecimalPlaces(2);

export function registerFactoryEmployeeBulkPayrollRoutes(app: Express) {
  // POST /api/factory/employees/bulk-payroll - bulk payroll deposit for multiple employees
  app.post(
    "/api/factory/employees/bulk-payroll",
    requireAuth,
    validateRequest(bulkPayrollInput),
    async (req: Request, res: Response) => {
      try {
        const companyId = resolveActiveCompanyId(req);
        if (!companyId) return sendNoCompanySelected(res);

        const { deposits, date, notes, effectiveDate } = req.body;
        if (!deposits || !Array.isArray(deposits) || deposits.length === 0) {
          return res.status(400).json({ message: "No deposits provided" });
        }
        if (!date) return res.status(400).json({ message: "Date is required" });

        // Validate: at least amount or deduction must be > 0. Amounts are taken at
        // cents, and only employees of this company post: the totals and the
        // expense/recovery legs are built from exactly the rows that get employee
        // legs, so the voucher balances.
        const candidates = deposits.flatMap((d) => {
          const amount = requestCents(d.amount);
          const deduction = requestCents(d.deduction);
          return d.employeeId && (amount.gt(0) || deduction.gt(0))
            ? [{ empId: parseInt(d.employeeId), amount, deduction }]
            : [];
        });
        const candidateIds = Array.from(new Set(candidates.map((d) => d.empId).filter(Number.isInteger)));
        const companyEmployees =
          candidateIds.length > 0
            ? await db
                .select({ id: employees.id })
                .from(employees)
                .where(and(inArray(employees.id, candidateIds), eq(employees.companyId, companyId)))
            : [];
        const companyEmployeeIds = new Set(companyEmployees.map((e) => e.id));
        const validDeposits = candidates.filter((d) => companyEmployeeIds.has(d.empId));
        if (validDeposits.length === 0) {
          return res.status(400).json({ message: "No valid deposit amounts provided" });
        }

        const totalSalaryExact = sumMoney(validDeposits.map((d) => d.amount));
        const totalDeductionExact = sumMoney(validDeposits.map((d) => d.deduction));
        const totalSalary = totalSalaryExact.toNumber();
        const totalDeduction = totalDeductionExact.toNumber();
        const totalNet = totalSalaryExact.minus(totalDeductionExact).toNumber();

        const txResult = await db.transaction(async (tx) => {
          // Get or create PAYROLL_DEPOSIT_EXPENSE ledger account
          let [payrollExpenseAccount] = await tx
            .select()
            .from(ledgerAccounts)
            .where(and(eq(ledgerAccounts.companyId, companyId), eq(ledgerAccounts.code, "PAYROLL_DEPOSIT_EXPENSE")));
          if (!payrollExpenseAccount) {
            [payrollExpenseAccount] = await tx
              .insert(ledgerAccounts)
              .values({
                companyId,
                code: "PAYROLL_DEPOSIT_EXPENSE",
                name: "Payroll Deposit Expense",
                accountType: "Indirect Expense",
                openingBalance: "0",
                active: true,
              })
              .returning();
          }

          const deductionAccount = await payrollDeductionRecoveryAccountTx(tx, companyId);

          // Phase 22 (C): one bulk voucher through the engine, engine-numbered (was
          // EMP-PAY-{Date.now()}), with the request's identity (a resend returns it).
          // DR Payroll Expense (gross) / CR Deduction Recovery; per employee CR the
          // salary earned and DR the deduction applied.
          const employeeRows = await tx
            .select()
            .from(employees)
            .where(
              and(
                inArray(
                  employees.id,
                  validDeposits.map((d) => d.empId)
                ),
                eq(employees.companyId, companyId)
              )
            );
          const employeeById = new Map(employeeRows.map((emp) => [emp.id, emp]));
          // Outstanding advances recover oldest first. A posted advance already
          // debited the employee, so its share of a deduction gets no line.
          const plans = new Map<number, Awaited<ReturnType<typeof planAdvanceRecoveriesTx>>>();
          for (const dep of validDeposits) {
            if (dep.deduction.gt(0) && employeeById.has(dep.empId)) {
              plans.set(
                dep.empId,
                await planAdvanceRecoveriesTx(tx, { companyId, employeeId: dep.empId, deduction: dep.deduction })
              );
            }
          }
          const entryDeduction = (dep: (typeof validDeposits)[number]) =>
            dep.deduction.minus(plans.get(dep.empId)?.postedTotal ?? 0);
          const recoveryCredit = sumMoney(validDeposits.map(entryDeduction));
          const lines: FactoryVoucherLine[] = [];
          if (totalSalaryExact.gt(0)) {
            lines.push({
              ledgerAccountId: payrollExpenseAccount.id,
              debit: totalSalaryExact,
              narration: notes || `Bulk payroll gross - ${validDeposits.length} employees`,
            });
          }
          if (recoveryCredit.gt(0)) {
            lines.push({
              ledgerAccountId: deductionAccount.id,
              credit: recoveryCredit,
              narration: `Payroll deductions`,
            });
          }
          for (const dep of validDeposits) {
            const emp = employeeById.get(dep.empId);
            if (!emp) continue;
            if (dep.amount.gt(0)) {
              lines.push({
                employeeId: dep.empId,
                credit: dep.amount,
                narration: `Salary for ${emp.firstName} ${emp.lastName}`,
              });
            }
            if (entryDeduction(dep).gt(0)) {
              lines.push({
                employeeId: dep.empId,
                debit: entryDeduction(dep),
                narration: `Deduction for ${emp.firstName} ${emp.lastName}`,
              });
            }
          }
          const { voucher: bulkVoucher, replayed } = await postFactoryVoucherTx(tx, {
            companyId,
            voucherDate: date,
            effectiveDate: (effectiveDate as string) || null,
            description: notes || `Bulk payroll - ${validDeposits.length} employees`,
            sourceModule: "ERP",
            source: { sourceType: "factory-bulk-payroll", sourceId: factoryRequestSourceId(req), phase: "voucher" },
            actor: factorySessionActor(req),
            lines,
          });
          const voucherNumber = bulkVoucher.voucherNumber;
          if (replayed) return { bulkVoucher, results: [] };

          // Per-employee: the advances and the running balance follow the net change
          const processDepartments = async () => {
            const results = [];
            for (const dep of validDeposits) {
              const { empId } = dep;
              const amount = dep.amount.toNumber();
              const deduction = dep.deduction.toNumber();
              const net = dep.amount.minus(dep.deduction).toNumber();
              const emp = employeeById.get(empId);
              if (!emp) continue;

              await applyAdvanceRecoveriesTx(tx, {
                companyId,
                employeeId: empId,
                date,
                voucherNumber,
                recoveries: plans.get(empId)?.recoveries ?? [],
              });

              // Update employee balance: net = salary - deduction (can go negative), in place.
              await incrementEmployeePayrollTotalsTx(tx, {
                companyId,
                employeeId: empId,
                deposit: dep.amount,
                deduction: dep.deduction,
              });

              results.push({ employeeId: empId, amount, deduction, net, name: `${emp.firstName} ${emp.lastName}` });
            }
            return results;
          };
          const results = await processDepartments();

          return { bulkVoucher, results };
        });

        res.json({ voucher: txResult.bulkVoucher, results: txResult.results, totalSalary, totalDeduction, totalNet });
      } catch (error: unknown) {
        sendHttpError(res, error);
      }
    }
  );
}
