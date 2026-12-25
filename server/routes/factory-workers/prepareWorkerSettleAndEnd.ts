// Extracted from ./registerFactoryWorkerSettleRoutes.ts
import type { Database } from "../../db";
import type { Request, Response } from "express";
import { parseId } from "../../lib/parseId";
import { getClientDate } from "../../lib/dateUtils";
import { eq, and } from "drizzle-orm";
import { factoryWorkers } from "@shared/schema";
import { checkFactoryWorkerContractAccess, getFactoryCompanyId, writeDaybookEntry } from "./_helpers";
import { removeFactoryWorkerFromCategories } from "../../lib/factoryWorkerCategoryMembership";
import { sendNoCompanySelected } from "../../lib/noCompanySelected";

export async function prepareWorkerSettleAndEnd(req: Request, res: Response, db: Database) {
  if (!checkFactoryWorkerContractAccess(req, res)) return { done: true as const, value: undefined };
  const companyId = req.body.companyId || getFactoryCompanyId(req);
  if (!companyId) return { done: true as const, value: sendNoCompanySelected(res) };

  const id = parseId(req.params.id);

  if (id === null) return { done: true as const, value: res.status(400).json({ message: "Invalid id" }) };
  const { startDate, endDate, hoursWorked, dryRun, payNow, cashAccountId, skipSettlement } = req.body;

  const [worker] = await db
    .select()
    .from(factoryWorkers)
    .where(and(eq(factoryWorkers.id, id), eq(factoryWorkers.companyId, companyId)));
  if (!worker) return { done: true as const, value: res.status(404).json({ message: "Worker not found" }) };
  if (!worker.active)
    return { done: true as const, value: res.status(400).json({ message: "Worker contract already ended" }) };

  // Skip-settlement: just deactivate the worker immediately, no payroll record created
  if (skipSettlement) {
    const today = getClientDate(req);
    const endEffective = endDate || today;
    await db
      .update(factoryWorkers)
      .set({ active: false, contractEndDate: endEffective, updatedAt: new Date() })
      .where(eq(factoryWorkers.id, id));
    await removeFactoryWorkerFromCategories(db, companyId, id);
    await writeDaybookEntry(db, {
      companyId,
      txDate: today,
      txType: "CONTRACT_ENDED",
      referenceId: id,
      referenceTable: "factory_workers",
      description: `Contract ended (no settlement) for ${worker.fullName}`,
      amountCurrency: 0,
      amountUsd: 0,
      createdBy: req.session.userId ?? undefined,
    });
    return { done: true as const, value: res.json({ skipped: true, workerUpdated: true }) };
  }

  if (!startDate || !endDate)
    return { done: true as const, value: res.status(400).json({ message: "startDate and endDate required" }) };

  const toDateStr = (v: unknown): string | null => {
    if (!v) return null;
    if (v instanceof Date) return v.toISOString().split("T")[0];
    return String(v).split("T")[0];
  };
  const resolveWorkerJoinDate = () => toDateStr(worker.contractStartDate) || toDateStr(worker.dateJoined) || null;
  const workerJoinDate = resolveWorkerJoinDate();
  const effectiveStart = workerJoinDate && workerJoinDate > startDate ? workerJoinDate : startDate;
  if (effectiveStart > endDate && dryRun) {
    return {
      done: true as const,
      value: res.json({
        earned: "0.00",
        paid: "0.00",
        advances: "0.00",
        balance: "0.00",
        effectiveStart,
        dryRun: true,
      }),
    };
  }
  return {
    done: false as const,
    companyId,
    id,
    endDate,
    hoursWorked,
    dryRun,
    payNow,
    cashAccountId,
    worker,
    effectiveStart,
  };
}
