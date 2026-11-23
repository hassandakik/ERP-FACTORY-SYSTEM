// Extracted from ./registerAdvanceManagementRoutesPart1.ts
import { getErrorMessage } from "../../lib/httpHandlers";
import { logger } from "../../lib/logger";
import type { Express, Request, Response } from "express";
import { db } from "../../db";
import { requireAuth } from "../../auth";
import { and, eq } from "drizzle-orm";
import { factoryAdvanceRepayments, factoryPayrolls, factoryWorkerAdvances } from "@shared/schema";
import { MoneyDecimal, toMoney } from "../../lib/money";
import type Decimal from "decimal.js";
import { getFactoryCompanyId } from "./advanceRouteHelpers";
import { emptyBody, emptyQuery, validateRequest, type RequestSchemas } from "../../lib/validateRequest";

const reconcileInput = { query: emptyQuery, body: emptyBody } satisfies RequestSchemas;

export function registerAdvanceManagementRoutesPart1Step1(app: Express) {
  app.post(
    "/api/factory/advances/reconcile",
    requireAuth,
    validateRequest(reconcileInput),
    async (req: Request, res: Response) => {
      try {
        const companyId = getFactoryCompanyId(req);
        if (!companyId) return res.status(400).json({ message: "No company selected" });

        // Load all salary-deduction advances for company (oldest first)
        const allAdvances = await db
          .select()
          .from(factoryWorkerAdvances)
          .where(
            and(
              eq(factoryWorkerAdvances.companyId, companyId),
              eq(factoryWorkerAdvances.repaymentType, "salary_deduction")
            )
          )
          .orderBy(factoryWorkerAdvances.workerId, factoryWorkerAdvances.advanceDate);

        // Load all payrolls that have advance deductions
        const allPayrolls = await db
          .select({
            workerId: factoryPayrolls.workerId,
            advances: factoryPayrolls.advances,
            periodStart: factoryPayrolls.periodStart,
          })
          .from(factoryPayrolls)
          .where(and(eq(factoryPayrolls.companyId, companyId)))
          .orderBy(factoryPayrolls.workerId, factoryPayrolls.periodStart);

        // Load all manual repayments (linked to specific advance IDs)
        const allRepayments = await db
          .select()
          .from(factoryAdvanceRepayments)
          .where(eq(factoryAdvanceRepayments.companyId, companyId))
          .orderBy(factoryAdvanceRepayments.advanceId, factoryAdvanceRepayments.repaymentDate);

        // Group by worker
        const advancesByWorker = new Map<number, typeof allAdvances>();
        for (const adv of allAdvances) {
          const list = advancesByWorker.get(adv.workerId) || [];
          list.push(adv);
          advancesByWorker.set(adv.workerId, list);
        }

        const zero = new MoneyDecimal(0);
        const payrollDeductionByWorker = new Map<number, Decimal>();
        for (const pr of allPayrolls) {
          const amt = toMoney(pr.advances);
          if (amt.gt(0)) {
            payrollDeductionByWorker.set(pr.workerId, (payrollDeductionByWorker.get(pr.workerId) ?? zero).plus(amt));
          }
        }

        // Manual repayments keyed by advanceId
        const manualRepaymentByAdvance = new Map<number, Decimal>();
        for (const rep of allRepayments) {
          manualRepaymentByAdvance.set(
            rep.advanceId,
            (manualRepaymentByAdvance.get(rep.advanceId) ?? zero).plus(toMoney(rep.amount))
          );
        }

        let updatedCount = 0;
        await db.transaction(async (tx: Parameters<Parameters<typeof db.transaction>[0]>[0]) => {
          for (const [workerId, advances] of advancesByWorker) {
            // Step 1: Reset each advance to its original amount minus manual repayments
            const balances: { id: number; bal: Decimal }[] = [];
            for (const adv of advances) {
              const original = toMoney(adv.amount);
              const manualPaid = manualRepaymentByAdvance.get(adv.id) ?? zero;
              balances.push({ id: adv.id, bal: MoneyDecimal.max(0, original.minus(manualPaid)) });
            }

            // Step 2: Apply total payroll deductions oldest-first
            let remaining = payrollDeductionByWorker.get(workerId) ?? zero;
            for (const entry of balances) {
              if (remaining.lte(0)) break;
              const deduct = MoneyDecimal.min(entry.bal, remaining);
              entry.bal = entry.bal.minus(deduct);
              remaining = remaining.minus(deduct);
            }

            // Step 3: Persist updated balances
            for (let i = 0; i < advances.length; i++) {
              const newBal = MoneyDecimal.max(0, balances[i].bal);
              const newBal2dp = newBal.toFixed(2);
              const fullyPaid = newBal.lte(0.001);
              const adv = advances[i];
              if (adv.remainingBalance !== newBal2dp || adv.fullyPaid !== fullyPaid) {
                await tx
                  .update(factoryWorkerAdvances)
                  .set({ remainingBalance: newBal2dp, fullyPaid })
                  .where(eq(factoryWorkerAdvances.id, adv.id));
                updatedCount++;
              }
            }
          }
        });

        res.json({ message: `Reconciliation complete — ${updatedCount} advance record(s) updated` });
      } catch (e: unknown) {
        logger.error("Advance reconcile error:", { error: e });
        res.status(500).json({ message: getErrorMessage(e) });
      }
    }
  );
}
