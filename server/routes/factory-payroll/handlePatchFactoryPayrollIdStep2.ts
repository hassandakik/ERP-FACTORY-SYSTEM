// Extracted from ./update.ts
import type { Database } from "../../db";
import type { Response } from "express";
import { getProductionBonusTotalsForPayrollIds } from "../../services/payroll/productionBonusPayrollService";
import { toMoney } from "../../lib/money";
import type { handlePatchFactoryPayrollIdStep1 } from "./handlePatchFactoryPayrollIdStep1";

export async function handlePatchFactoryPayrollIdStep2(
  {
    id,
    status,
  }: Pick<Extract<Awaited<ReturnType<typeof handlePatchFactoryPayrollIdStep1>>, { done: false }>, "id" | "status">,
  db: Database,
  res: Response
) {
  const productionTotals = (await getProductionBonusTotalsForPayrollIds(db, [id])).get(id) ?? {
    approved: 0,
    pending: 0,
    rejected: 0,
    totalSuggested: 0,
    pendingCount: 0,
    approvedCount: 0,
    rejectedCount: 0,
  };
  const approvedProductionBonus = productionTotals.approved;

  if ((status === "APPROVED" || status === "PAID") && productionTotals.pendingCount > 0) {
    return {
      done: true as const,
      value: res.status(409).json({
        message: `Decide the ${productionTotals.pendingCount} pending production bonus item(s) before approving or paying this payroll.`,
        pendingProductionBonus: productionTotals.pending.toFixed(2),
      }),
    };
  }

  const approvedBonusExact = toMoney(approvedProductionBonus);
  return { done: false as const, productionTotals, approvedProductionBonus, approvedBonusExact };
}
