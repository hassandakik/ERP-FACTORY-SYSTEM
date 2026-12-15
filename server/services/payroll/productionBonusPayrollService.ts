import { sql } from "drizzle-orm";
import Decimal from "decimal.js";
import { sqlArray } from "../../lib/sqlArray";
import { resultRows as rows } from "../../lib/queryResult";
import type { DatabaseOrTransaction } from "../../db";
import { rebuildPayrollGenVoucher } from "../../routes/payroll/_payrollAccountingHelper";
import { calculateProductionBonusPreview } from "../factory/productionBonusPreview";
import {
  EMPTY_TOTALS,
  loadSavedPlanEntries,
  loadLinkedWorkerGroupsForPeriod,
  activeLinkedGroupsForDate,
  getProductionBonusTotalsForPayrollIds,
  type PayrollProductionBonusTotals,
  type PayrollProductionBonusAllocationDetail,
} from "./productionBonusPayrollServiceHelpers";
export {
  getProductionBonusTotalsForPayrollIds,
  type PayrollProductionBonusTotals,
  type PayrollProductionBonusAllocationDetail,
} from "./productionBonusPayrollServiceHelpers";

const ELIGIBLE_BALE_STATUSES = ["IN_STOCK", "SOLD", "RESERVED_FOR_ORDER", "DISPATCHED", "FINALIZED"] as const;

async function loadActualMap(
  executor: DatabaseOrTransaction,
  companyId: number,
  startDate: string,
  endDate: string
): Promise<Map<string, number>> {
  const result = await executor.execute(sql`
    SELECT a.stock_entry_date::text AS "productionDate", a.production_position_id AS "positionId",
           COUNT(*)::integer AS "actualBales"
    FROM factory_bale_production_attributions a
    JOIN factory_bales b ON b.id = a.bale_id AND b.company_id = a.company_id
    WHERE a.company_id = ${companyId}
      AND a.stock_entry_date BETWEEN ${startDate}::date AND ${endDate}::date
      AND a.production_position_id IS NOT NULL
      AND b.deleted_at IS NULL
      AND b.status = ANY(${sqlArray([...ELIGIBLE_BALE_STATUSES])})
    GROUP BY a.stock_entry_date, a.production_position_id
  `);
  const map = new Map<string, number>();
  for (const row of rows(result))
    map.set(`${String(row.productionDate)}:${Number(row.positionId)}`, Number(row.actualBales ?? 0));
  return map;
}

export async function syncProductionBonusProposalsForPeriod(
  executor: DatabaseOrTransaction,
  companyId: number,
  startDate: string,
  endDate: string
): Promise<void> {
  const [planEntries, actualMap, linkedWorkerWindows] = await Promise.all([
    loadSavedPlanEntries(executor, companyId, startDate, endDate),
    loadActualMap(executor, companyId, startDate, endDate),
    loadLinkedWorkerGroupsForPeriod(executor, companyId, startDate, endDate),
  ]);

  for (const entry of planEntries) {
    const existingResult = await executor.execute(sql`
      SELECT r.id,
             EXISTS (
               SELECT 1 FROM factory_production_bonus_allocations a
               WHERE a.run_id = r.id AND a.decision_status <> 'PENDING'
             ) AS "hasDecision"
      FROM factory_production_bonus_runs r
      WHERE r.company_id = ${companyId}
        AND r.production_date = ${entry.productionDate}::date
        AND r.position_id = ${entry.positionId}
      LIMIT 1
    `);
    const existing = rows(existingResult)[0] ?? null;
    if (existing?.hasDecision === true) continue;

    const actualBales = actualMap.get(`${entry.productionDate}:${entry.positionId}`) ?? 0;
    const linkedWorkerGroups = activeLinkedGroupsForDate(linkedWorkerWindows, entry.productionDate, entry.members);
    const preview = calculateProductionBonusPreview({
      targetBales: entry.targetBales,
      actualBales,
      bonusPerExtraBale: entry.bonusPerExtraBale,
      bonusEnabled: entry.bonusEnabled,
      members: entry.members,
      ...(linkedWorkerGroups.length > 0 ? { linkedWorkerGroups } : {}),
    });

    const runResult = await executor.execute(sql`
      INSERT INTO factory_production_bonus_runs (
        company_id, plan_id, plan_entry_id, production_date, position_id,
        position_name_snapshot, target_bales, actual_bales, extra_bales,
        bonus_per_extra_bale, bonus_pool, member_count, status, updated_at
      ) VALUES (
        ${companyId}, ${entry.planId}, ${entry.planEntryId}, ${entry.productionDate}::date, ${entry.positionId},
        ${entry.positionName}, ${entry.targetBales}, ${actualBales}, ${preview.extraBales},
        ${String(entry.bonusPerExtraBale)}, ${preview.bonusPool.toFixed(2)}, ${entry.members.length}, 'PENDING', NOW()
      )
      ON CONFLICT (company_id, production_date, position_id)
      DO UPDATE SET plan_id = EXCLUDED.plan_id, plan_entry_id = EXCLUDED.plan_entry_id,
        position_name_snapshot = EXCLUDED.position_name_snapshot, target_bales = EXCLUDED.target_bales,
        actual_bales = EXCLUDED.actual_bales, extra_bales = EXCLUDED.extra_bales,
        bonus_per_extra_bale = EXCLUDED.bonus_per_extra_bale, bonus_pool = EXCLUDED.bonus_pool,
        member_count = EXCLUDED.member_count, updated_at = NOW()
      RETURNING id
    `);
    const runId = Number(rows(runResult)[0]?.id);
    if (!runId) throw new Error("Could not create production bonus proposal");

    await executor.execute(sql`
      DELETE FROM factory_production_bonus_allocations
      WHERE run_id = ${runId} AND decision_status = 'PENDING'
    `);
    if (preview.bonusPool <= 0 || !preview.distributable) continue;

    for (const allocation of preview.allocations) {
      if (allocation.amount <= 0) continue;
      await executor.execute(sql`
        INSERT INTO factory_production_bonus_allocations (
          company_id, run_id, worker_id, worker_name_snapshot, amount,
          decision_status, created_at, updated_at
        ) VALUES (
          ${companyId}, ${runId}, ${allocation.workerId}, ${allocation.workerName},
          ${allocation.amount.toFixed(2)}, 'PENDING', NOW(), NOW()
        )
        ON CONFLICT (run_id, worker_id)
        DO UPDATE SET worker_name_snapshot = EXCLUDED.worker_name_snapshot,
          amount = EXCLUDED.amount, updated_at = NOW()
      `);
    }
  }
}

/**
 * Runs `work` atomically: inside a new transaction when given the pool handle,
 * or inside a savepoint when the caller already holds a transaction. Executors
 * without a `transaction` method (test doubles) run `work` directly.
 */
async function runAtomically(
  executor: DatabaseOrTransaction,
  work: (tx: DatabaseOrTransaction) => Promise<void>
): Promise<void> {
  const transactional = executor as { transaction?: unknown };
  if (typeof transactional.transaction !== "function") return work(executor);
  await (executor.transaction as (fn: (tx: DatabaseOrTransaction) => Promise<void>) => Promise<void>)(work);
}

/**
 * Locks the payroll row for the rest of the transaction and returns it. Every
 * caller that attaches bonuses goes through this lock, so two concurrent
 * attaches for one payroll run one after the other and the second sees the
 * allocations the first already attached.
 */
async function lockPayrollForBonusAttach(executor: DatabaseOrTransaction, payrollId: number) {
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

async function attachProductionBonusesToLockedPayroll(executor: DatabaseOrTransaction, payrollId: number) {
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

/**
 * Attach unclaimed allocations only to DRAFT payroll. If an APPROVED allocation
 * survived a deleted payroll, reattachment adds just that approved delta back to
 * total bonus/net and rebuilds the normal PAYROLL-GEN voucher. This preserves
 * transport and every other payroll component because net is adjusted by delta,
 * not reconstructed from a shortened formula.
 *
 * The allocation claim, the bonus/net update and the voucher rebuild commit
 * together under a row lock on the payroll, so a crash cannot leave claimed
 * allocations unpaid and concurrent calls cannot apply the delta twice.
 */
export async function attachProductionBonusesToPayroll(
  executor: DatabaseOrTransaction,
  payrollId: number
): Promise<void> {
  await runAtomically(executor, (tx) => attachProductionBonusesToLockedPayroll(tx, payrollId));
}

export async function prepareProductionBonusesForPayroll(
  executor: DatabaseOrTransaction,
  payrollId: number
): Promise<void> {
  await runAtomically(executor, async (tx) => {
    const payroll = await lockPayrollForBonusAttach(tx, payrollId);
    if (!payroll) throw new Error("Payroll record not found");
    if (String(payroll.status) !== "DRAFT") return;

    await syncProductionBonusProposalsForPeriod(
      tx,
      Number(payroll.companyId),
      String(payroll.periodStart),
      String(payroll.periodEnd)
    );
    await attachProductionBonusesToLockedPayroll(tx, payrollId);
  });
}

export async function getProductionBonusDetailsForPayroll(
  executor: DatabaseOrTransaction,
  payrollId: number
): Promise<{ totals: PayrollProductionBonusTotals; allocations: PayrollProductionBonusAllocationDetail[] }> {
  await prepareProductionBonusesForPayroll(executor, payrollId);
  const detailResult = await executor.execute(sql`
    SELECT a.id AS "allocationId", r.id AS "runId", r.production_date::text AS "productionDate",
      r.position_id AS "positionId", r.position_name_snapshot AS "positionName",
      r.target_bales AS "targetBales", r.actual_bales AS "actualBales", r.extra_bales AS "extraBales",
      r.bonus_per_extra_bale::text AS rate, r.bonus_pool::text AS "bonusPool", r.member_count AS "memberCount",
      a.worker_id AS "workerId", a.worker_name_snapshot AS "workerName", a.amount::text AS amount,
      a.decision_status AS "decisionStatus", a.decided_by AS "decidedBy",
      a.decided_at::text AS "decidedAt", a.decision_note AS "decisionNote"
    FROM factory_production_bonus_allocations a
    JOIN factory_production_bonus_runs r ON r.id = a.run_id
    WHERE a.payroll_id = ${payrollId}
    ORDER BY r.production_date, r.position_name_snapshot, a.worker_id
  `);
  const allocations = rows(detailResult).map((row) => ({
    allocationId: Number(row.allocationId),
    runId: Number(row.runId),
    productionDate: String(row.productionDate),
    positionId: Number(row.positionId),
    positionName: String(row.positionName),
    targetBales: Number(row.targetBales ?? 0),
    actualBales: Number(row.actualBales ?? 0),
    extraBales: Number(row.extraBales ?? 0),
    rate: Number(row.rate ?? 0),
    bonusPool: Number(row.bonusPool ?? 0),
    memberCount: Number(row.memberCount ?? 0),
    workerId: Number(row.workerId),
    workerName: String(row.workerName),
    amount: Number(row.amount ?? 0),
    decisionStatus: String(row.decisionStatus) as "PENDING" | "APPROVED" | "REJECTED",
    decidedBy: row.decidedBy == null ? null : String(row.decidedBy),
    decidedAt: row.decidedAt == null ? null : String(row.decidedAt),
    decisionNote: row.decisionNote == null ? null : String(row.decisionNote),
  }));
  const totals = (await getProductionBonusTotalsForPayrollIds(executor, [payrollId])).get(payrollId) ?? {
    ...EMPTY_TOTALS,
  };
  return { totals, allocations };
}

export async function updateProductionBonusRunStatuses(
  executor: DatabaseOrTransaction,
  runIds: number[]
): Promise<void> {
  for (const runId of [...new Set(runIds)]) {
    await executor.execute(sql`
      UPDATE factory_production_bonus_runs r
      SET status = CASE
        WHEN NOT EXISTS (SELECT 1 FROM factory_production_bonus_allocations a WHERE a.run_id = r.id) THEN 'PENDING'
        WHEN NOT EXISTS (SELECT 1 FROM factory_production_bonus_allocations a WHERE a.run_id = r.id AND a.decision_status <> 'APPROVED') THEN 'APPROVED'
        WHEN NOT EXISTS (SELECT 1 FROM factory_production_bonus_allocations a WHERE a.run_id = r.id AND a.decision_status <> 'REJECTED') THEN 'REJECTED'
        WHEN EXISTS (SELECT 1 FROM factory_production_bonus_allocations a WHERE a.run_id = r.id AND a.decision_status <> 'PENDING') THEN 'PARTIAL'
        ELSE 'PENDING'
      END,
      updated_at = NOW()
      WHERE r.id = ${runId}
    `);
  }
}
