/**
 * payrollCoreRoutes: PayrollGenerate endpoints.
 *
 * Registered by ./index.ts in the original order; Express resolves
 * first-match, so that order is behaviour.
 */
import type { Express, Request, Response } from "express";
import { getErrorMessage } from "../../../lib/httpHandlers";
import { db } from "../../../db";
import { requireAuth } from "../../../auth";
import { validateRequest } from "../../../lib/validateRequest";
import { payrollGenerateBulkInput } from "./payrollCoreSchemas";
import {
  allocatePayrollAccountingAmounts,
  moneyFromCents,
} from "../../../services/accounting/payrollAccountingAmounts";
import { eq, and, sql, gte, lte, inArray } from "drizzle-orm";
import { MoneyDecimal, toMoney } from "../../../lib/money";
import { factoryPayrolls, factoryWorkerDeductions } from "@shared/schema";
import { lockPayrollAdvances, settleAdvancesForPayroll, writeDaybookEntry } from "./_helpers";
import { computeWorkerPayAmounts } from "./workerPayAmounts";
import {
  assertNoOverlappingPayroll,
  PayrollPeriodOverlapError,
} from "../../../services/payroll/payrollPeriodOverlapPolicy";
import { payrollGenerateStep1, payrollGenerateStep2 } from "./generateSteps";
import { type PayrollWorkerExpense, postPayrollGenerationJournalTx } from "./generateJournal";

export function registerPayrollGenerateRoutes(app: Express) {
  // POST /api/factory/payrolls/generate-bulk - Generate draft payrolls for multiple workers
  app.post(
    "/api/factory/payrolls/generate-bulk",
    requireAuth,
    validateRequest(payrollGenerateBulkInput),
    async (req: Request, res: Response) => {
      try {
        const step1 = await payrollGenerateStep1(req, res);
        if (step1.done) return step1.value;
        const {
          companyId,
          periodStart,
          periodEnd,
          cashAccountId,
          notes,
          advanceOverrides,
          transportOverrides,
          days,
          bonus,
          overrideFor,
          targetWorkers,
          workerIdList,
        } = step1;

        const {
          attendanceByWorker,
          deductionByWorker,
          deductionAmtByWorker,
          payableAccGen,
          advancesAccGen,
          workerAccCache,
        } = await payrollGenerateStep2({ companyId, periodStart, periodEnd, targetWorkers, workerIdList });

        const created = await db.transaction(async (tx) => {
          // Guard a concurrent overlapping run while the company-wide advisory
          // lock is held; no advances or ledger entries have been written yet.
          await tx.execute(
            sql`SELECT pg_advisory_xact_lock(hashtext(${`factory-payroll-company:${companyId}`})::bigint)`
          );
          if (workerIdList.length > 0) {
            const lockedExisting = await tx
              .select({
                id: factoryPayrolls.id,
                workerId: factoryPayrolls.workerId,
                periodStart: factoryPayrolls.periodStart,
                periodEnd: factoryPayrolls.periodEnd,
                status: factoryPayrolls.status,
              })
              .from(factoryPayrolls)
              .where(
                and(
                  eq(factoryPayrolls.companyId, companyId),
                  inArray(factoryPayrolls.workerId, workerIdList),
                  lte(factoryPayrolls.periodStart, periodEnd),
                  gte(factoryPayrolls.periodEnd, periodStart)
                )
              )
              .for("update");
            assertNoOverlappingPayroll(lockedExisting, workerIdList, periodStart, periodEnd);
          }
          const advancesByWorker = await lockPayrollAdvances(tx, companyId, workerIdList);
          let count = 0;
          let totalNetCents = 0;
          let totalAdvanceDeductionsCents = 0;
          // Track the exact persisted two-decimal worker values used by accounting.
          const workerExpenses: PayrollWorkerExpense[] = [];
          for (const worker of targetWorkers) {
            const advances = advancesByWorker.get(worker.id) ?? [];
            const {
              base,
              transport,
              advanceDeduction,
              pendingDeductions: workerPendingDeductions,
              net,
            } = computeWorkerPayAmounts({
              worker,
              days,
              periodStart,
              periodEnd,
              attendance: attendanceByWorker.get(worker.id) || [],
              bonus,
              transportOverride: overrideFor(transportOverrides, worker.id),
              advanceBalance: advances.reduce(
                (sum, advance) => sum.plus(advance.remainingBalance),
                new MoneyDecimal(0)
              ),
              advanceOverride: overrideFor(advanceOverrides, worker.id),
              pendingDeductions: deductionAmtByWorker[worker.id] ?? new MoneyDecimal(0),
            });
            const accounting = allocatePayrollAccountingAmounts({
              netSalary: net.toFixed(2),
              advances: advanceDeduction.toFixed(2),
              bonus: bonus.toFixed(2),
            });
            const workerName = (worker.fullName as string) || `Worker #${worker.id}`;
            workerExpenses.push({
              workerId: worker.id,
              workerName,
              salAmt: accounting.salaryExpense,
              bonAmt: accounting.bonusExpense,
            });
            const [newPayroll] = await tx
              .insert(factoryPayrolls)
              .values({
                companyId,
                workerId: worker.id,
                periodStart,
                periodEnd,
                baseSalary: base.toFixed(2),
                bonuses: bonus.toFixed(2),
                transport: transport.toFixed(2),
                baleEarnings: "0",
                kgEarnings: "0",
                overtimePay: "0",
                deductions: workerPendingDeductions.toFixed(2),
                advances: accounting.advances,
                netSalary: accounting.netSalary,
                balesCount: 0,
                kgProcessed: "0",
                overtimeHours: "0",
                status: "DRAFT",
                notes: notes || null,
                cashAccountId: cashAccountId ? parseInt(cashAccountId) : null,
              })
              .returning({ id: factoryPayrolls.id });
            // Mark pending deductions as applied
            if (deductionByWorker[worker.id]?.length) {
              await tx
                .update(factoryWorkerDeductions)
                .set({ applied: true, payrollId: newPayroll.id })
                .where(inArray(factoryWorkerDeductions.id, deductionByWorker[worker.id]));
            }
            // Settle the same cent-exact advance amount persisted on the payroll.
            await settleAdvancesForPayroll(tx, advances, accounting.advances);
            totalNetCents += accounting.netCents;
            totalAdvanceDeductionsCents += accounting.advanceCents;
            count++;
          }
          await postPayrollGenerationJournalTx(tx, req, {
            companyId,
            periodStart,
            periodEnd,
            count,
            totalNetCents,
            totalAdvanceDeductionsCents,
            workerExpenses,
            workerAccCache,
            payableAccGen,
            advancesAccGen,
          });
          const totalNet = toMoney(moneyFromCents(totalNetCents)).toNumber();
          await writeDaybookEntry(tx, {
            companyId,
            txDate: periodStart,
            txType: "PAYROLL_GENERATED",
            description: `Payroll generated: ${count} worker${count !== 1 ? "s" : ""} for period ${periodStart} – ${periodEnd}`,
            amountCurrency: totalNet,
            amountUsd: totalNet,
          });
          return count;
        });
        res.json({ created });
      } catch (error: unknown) {
        const status = error instanceof PayrollPeriodOverlapError ? error.status : 500;
        res.status(status).json({ message: getErrorMessage(error) });
      }
    }
  );
}
