import { getErrorMessage } from "../../../lib/httpHandlers";
import { logger } from "../../../lib/logger";
import type { Express, Request, Response } from "express";
import { db } from "../../../db";
import { requireAuth } from "../../../auth";
import { eq, and, inArray } from "drizzle-orm";
import { factoryWorkers, factoryPayrolls, factoryWorkerAdvances, factoryAdvanceRepayments } from "@shared/schema";
import { getFactoryCompanyId } from "./helpers";
import type Decimal from "decimal.js";
import { MoneyDecimal, toMoney } from "../../../lib/money";
import { z } from "zod";
import {
  emptyQuery,
  idParams,
  validateRequest,
  validatedInput,
  type RequestSchemas,
} from "../../../lib/validateRequest";
import { registerWorkerAdvanceAdminRoutesStep1, numeric, text } from "./registerWorkerAdvanceAdminRoutesStep1";

const updateAdvanceInput = {
  params: idParams,
  query: emptyQuery,
  body: z.strictObject({
    // Read before the session company (no client sends it).
    companyId: numeric.optional(),
    notes: text,
    advanceDate: text,
  }),
} satisfies RequestSchemas;

export function registerWorkerAdvanceAdminRoutes(app: Express) {
  registerWorkerAdvanceAdminRoutesStep1(app);

  // PATCH /api/factory/advances/:id - Edit advance (admin/owner only)
  app.patch(
    "/api/factory/advances/:id",
    requireAuth,
    validateRequest(updateAdvanceInput),
    async (req: Request, res: Response) => {
      try {
        const currentRole = req.session.currentRole;
        if (currentRole !== "Admin" && currentRole !== "Owner" && currentRole !== "Developer") {
          return res.status(403).json({ message: "Only Admin or Owner can edit advances" });
        }
        const companyId = req.body.companyId || getFactoryCompanyId(req);
        if (!companyId) return res.status(400).json({ message: "No company selected" });
        const id = validatedInput(req, updateAdvanceInput).params.id;

        const updates: Partial<typeof factoryWorkerAdvances.$inferInsert> = {};
        if (req.body.notes !== undefined) updates.notes = req.body.notes;
        if (req.body.advanceDate) updates.advanceDate = req.body.advanceDate;

        // A body carrying none of the updatable fields reaches drizzle as
        // .set({}), which throws "No values to set" and surfaced as a 500.
        if (Object.keys(updates).length === 0) {
          return res.status(400).json({ message: "No fields to update" });
        }

        const [updated] = await db
          .update(factoryWorkerAdvances)
          .set(updates)
          .where(and(eq(factoryWorkerAdvances.id, id), eq(factoryWorkerAdvances.companyId, companyId)))
          .returning();

        if (!updated) return res.status(404).json({ message: "Advance not found" });
        res.json(updated);
      } catch (error: unknown) {
        logger.error("Error updating advance:", { error: error });
        res.status(500).json({ message: getErrorMessage(error) });
      }
    }
  );

  // GET /api/factory/advances/reconcile/preview - Dry-run reconciliation, returns what would change
  app.get("/api/factory/advances/reconcile/preview", requireAuth, async (req: Request, res: Response) => {
    try {
      const companyId = getFactoryCompanyId(req);
      if (!companyId) return res.status(400).json({ message: "No company selected" });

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

      const allPayrolls = await db
        .select({
          workerId: factoryPayrolls.workerId,
          advances: factoryPayrolls.advances,
          periodStart: factoryPayrolls.periodStart,
        })
        .from(factoryPayrolls)
        .where(eq(factoryPayrolls.companyId, companyId))
        .orderBy(factoryPayrolls.workerId, factoryPayrolls.periodStart);

      const allRepayments = await db
        .select()
        .from(factoryAdvanceRepayments)
        .where(eq(factoryAdvanceRepayments.companyId, companyId))
        .orderBy(factoryAdvanceRepayments.advanceId, factoryAdvanceRepayments.repaymentDate);

      // Worker names
      const workerIds = [...new Set(allAdvances.map((a) => a.workerId))];
      let workerMap: Record<number, string> = {};
      if (workerIds.length > 0) {
        const wRows = await db
          .select({ id: factoryWorkers.id, fullName: factoryWorkers.fullName })
          .from(factoryWorkers)
          .where(inArray(factoryWorkers.id, workerIds));
        workerMap = Object.fromEntries(wRows.map((w) => [w.id, w.fullName]));
      }

      const advancesByWorker = new Map<number, typeof allAdvances>();
      for (const adv of allAdvances) {
        const list = advancesByWorker.get(adv.workerId) || [];
        list.push(adv);
        advancesByWorker.set(adv.workerId, list);
      }

      // Exact decimals: a float balance such as 0.30000000000000004 used to read
      // as a change against the stored 0.30.
      const zero = new MoneyDecimal(0);
      const payrollDeductionByWorker = new Map<number, Decimal>();
      for (const pr of allPayrolls) {
        const amt = toMoney(pr.advances);
        if (amt.gt(0))
          payrollDeductionByWorker.set(pr.workerId, (payrollDeductionByWorker.get(pr.workerId) ?? zero).plus(amt));
      }

      const manualRepaymentByAdvance = new Map<number, Decimal>();
      for (const rep of allRepayments) {
        manualRepaymentByAdvance.set(
          rep.advanceId,
          (manualRepaymentByAdvance.get(rep.advanceId) ?? zero).plus(toMoney(rep.amount))
        );
      }

      const changes: unknown[] = [];
      for (const [workerId, advances] of advancesByWorker) {
        const balances: { id: number; bal: Decimal }[] = [];
        for (const adv of advances) {
          const original = toMoney(adv.amount);
          const manualPaid = manualRepaymentByAdvance.get(adv.id) ?? zero;
          balances.push({ id: adv.id, bal: MoneyDecimal.max(0, original.minus(manualPaid)) });
        }
        let remaining = payrollDeductionByWorker.get(workerId) ?? zero;
        for (const entry of balances) {
          if (remaining.lte(0)) break;
          const deduct = MoneyDecimal.min(entry.bal, remaining);
          entry.bal = entry.bal.minus(deduct);
          remaining = remaining.minus(deduct);
        }
        for (let i = 0; i < advances.length; i++) {
          const adv = advances[i];
          const newBal = MoneyDecimal.max(0, balances[i].bal);
          const newBal2dp = newBal.toFixed(2);
          const newFullyPaid = newBal.lte("0.001");
          const currentBal = toMoney(adv.remainingBalance);
          const changed = adv.remainingBalance !== newBal2dp || adv.fullyPaid !== newFullyPaid;
          changes.push({
            advanceId: adv.id,
            workerId,
            workerName: workerMap[workerId] || `Worker #${workerId}`,
            advanceDate: adv.advanceDate,
            originalAmount: adv.amount,
            currentBalance: currentBal.toFixed(2),
            newBalance: newBal2dp,
            currentFullyPaid: adv.fullyPaid,
            newFullyPaid,
            changed,
          });
        }
      }

      res.json({ changes, totalAdvances: allAdvances.length });
    } catch (e: unknown) {
      logger.error("Advance reconcile preview error:", { error: e });
      res.status(500).json({ message: getErrorMessage(e) });
    }
  });

  // POST /api/factory/advances/reconcile - Recalculate all advance remaining balances from historical payrolls
}
