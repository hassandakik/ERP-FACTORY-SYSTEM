// Extracted from ./productionBonusPayrollService.ts
import { sql } from "drizzle-orm";
import Decimal from "decimal.js";
import { resultRows as rows } from "../../lib/queryResult";
import type { DatabaseOrTransaction } from "../../db";
import { rebuildPayrollGenVoucher } from "../../routes/payroll/_payrollAccountingHelper";
import { EMPTY_TOTALS, getProductionBonusTotalsForPayrollIds } from "./productionBonusPayrollServiceHelpers";

/**
 * Locks the payroll row for the rest of the transaction and returns it. Every
 * caller that attaches bonuses goes through this lock, so two concurrent
 * attaches for one payroll run one after the other and the second sees the
 * allocations the first already attached.
 */
export async function lockPayrollForBonusAttach(executor: DatabaseOrTransaction, payrollId: number) {
  const payrollResult = await executor.execute(sql`
    SELECT id, company_id AS "companyId", worker_id AS "workerId",
           period_start::text AS "periodStart", period_end::text AS "periodEnd", status,
           bonuses::text AS bonuses, net_salary::text AS "netSalary"
    FROM factory_payrolls WHERE id = ${payrollId} LIMIT 1
    FOR UPDATE
  `);
  return rows(payrollResult)[0];
}

function decimalOf(value: unknown): Decimal {
  const text = String(value ?? "").trim();
  return new Decimal(text === "" ? 0 : text);
}

/**
 * New bonus and net salary once the approved production bonus moves from
 * `oldApproved` to `newApproved`, or null when it did not move. Other bonus
 * components and every other part of net pay are kept by adjusting by delta.
 */
function adjustPayForApprovedBonus(
  payroll: Record<string, unknown>,
  oldApprovedValue: unknown,
  newApprovedValue: unknown
): { bonuses: string; netSalary: string } | null {
  const oldApproved = decimalOf(oldApprovedValue);
  const newApproved = decimalOf(newApprovedValue);
  if (newApproved.equals(oldApproved)) return null;

  const oldTotalBonus = decimalOf(payroll.bonuses);
  const otherBonus = Decimal.max(0, oldTotalBonus.minus(oldApproved));
  const newTotalBonus = otherBonus.plus(newApproved).toDecimalPlaces(2, Decimal.ROUND_HALF_UP);
  const newNet = decimalOf(payroll.netSalary)
    .plus(newTotalBonus.minus(oldTotalBonus))
    .toDecimalPlaces(2, Decimal.ROUND_HALF_UP);
  return { bonuses: newTotalBonus.toFixed(2), netSalary: newNet.toFixed(2) };
}

export async function attachProductionBonusesToLockedPayroll(executor: DatabaseOrTransaction, payrollId: number) {
  const payroll = await lockPayrollForBonusAttach(executor, payrollId);
  if (!payroll) throw new Error("Payroll record not found");
  if (String(payroll.status) !== "DRAFT") return;

  const oldTotals = (await getProductionBonusTotalsForPayrollIds(executor, [payrollId])).get(payrollId) ?? EMPTY_TOTALS;
  await executor.execute(sql`
    UPDATE factory_production_bonus_allocations a
    SET payroll_id = ${payrollId}, updated_at = NOW()
    FROM factory_production_bonus_runs r
    WHERE a.run_id = r.id
      AND a.company_id = ${Number(payroll.companyId)}
      AND a.worker_id = ${Number(payroll.workerId)}
      AND a.payroll_id IS NULL
      -- A direct Production Targets bonus payout is mutually exclusive with
      -- the legacy Production Planner bonus for the same worker/date.
      AND NOT EXISTS (
        SELECT 1 FROM factory_target_bonus_payments paid
        JOIN factory_target_bonus_reviews reviewed ON reviewed.id = paid.review_id
        WHERE paid.company_id = a.company_id
          AND reviewed.company_id = a.company_id
          AND paid.worker_id = a.worker_id
          AND reviewed.production_date = r.production_date
      )
      AND r.production_date BETWEEN ${String(payroll.periodStart)}::date AND ${String(payroll.periodEnd)}::date
  `);
  const newTotals = (await getProductionBonusTotalsForPayrollIds(executor, [payrollId])).get(payrollId) ?? EMPTY_TOTALS;

  const adjusted = adjustPayForApprovedBonus(payroll, oldTotals.approved, newTotals.approved);
  if (!adjusted) return;
  await executor.execute(sql`
    UPDATE factory_payrolls
    SET bonuses = ${adjusted.bonuses}, net_salary = ${adjusted.netSalary}
    WHERE id = ${payrollId}
  `);
  await rebuildPayrollGenVoucher(
    executor,
    Number(payroll.companyId),
    String(payroll.periodStart),
    String(payroll.periodEnd)
  );
}
