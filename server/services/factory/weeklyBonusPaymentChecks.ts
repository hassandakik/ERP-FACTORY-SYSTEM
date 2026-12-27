/**
 * What a weekly production bonus must pass before it is paid: the immutable
 * review and its frozen snapshot, the worker/week payment claim, and no other
 * bonus or payroll for the same days.
 */
import { sql } from "drizzle-orm";
import type { DbTransaction } from "../../db";
import { HttpError } from "../../lib/httpHandlers";
import { resultRows } from "../../lib/queryResult";
import { exactBonusCents } from "./targetBonusPaymentPolicy";
import { weeklyBonusReviewToken } from "./weeklyBonusReviewSnapshot";

type Row = Record<string, unknown>;
export const firstRow = (result: unknown): Row | undefined => resultRows<Row>(result)[0];
export function conflict(message: string): never {
  throw new HttpError(409, message);
}
export function validId(n: number): boolean {
  return Number.isSafeInteger(n) && n > 0;
}
export async function reviewedWeekTx(tx: DbTransaction, companyId: number, weekStart: string, workerId: number) {
  const row = firstRow(
    await tx.execute(sql`
    SELECT rv.id, rv.status, rv.bonus_amount::text AS amount,
      rv.week_start::text AS "weekStart", rv.week_end::text AS "weekEnd",
      rv.extra_bales::text AS "extraBales",
      rv.credited_bales AS "creditedBales", rv.target_bales::text AS "targetBales",
      rv.method_version_id AS "methodVersionId",
      rv.snapshot_json AS snapshot, rv.snapshot_hash AS "snapshotHash",
      rv.worker_name_snapshot AS "workerName"
    FROM factory_target_bonus_weekly_reviews rv
    WHERE rv.company_id = ${companyId} AND rv.worker_id = ${workerId}
      AND rv.week_start = ${weekStart}::date
    FOR UPDATE OF rv
  `)
  );
  if (!row) throw new HttpError(404, "Reviewed weekly bonus not found");
  const approvedAmount = exactBonusCents(row.amount);
  if (!approvedAmount || Number(row.extraBales) <= 0) conflict("Reviewed weekly bonus has no positive entitlement");
  // The review is immutable. Verify its signed frozen snapshot has not drifted,
  // and the selected fee version still exists for this company.
  const snapshot = row.snapshot;
  validatePaymentSnapshot(snapshot);
  const saved = snapshot as Record<string, unknown>;
  const verifySavedBonus = () => {
    if (
      saved.companyId !== companyId ||
      saved.workerId !== workerId ||
      saved.weekStart !== weekStart ||
      saved.weekEnd !== row.weekEnd ||
      saved.method !== "weekly_flat" ||
      Number(saved.methodVersionId) !== Number(row.methodVersionId) ||
      saved.amount !== approvedAmount ||
      saved.targetBales !== row.targetBales ||
      saved.creditedBales !== Number(row.creditedBales) ||
      saved.extraBales !== row.extraBales ||
      weeklyBonusReviewToken(saved) !== row.snapshotHash
    )
      conflict("Weekly review snapshot integrity check failed");
  };
  verifySavedBonus();
  const method = firstRow(
    await tx.execute(sql`
    SELECT id, method FROM factory_production_target_bonus_weekly_methods
    WHERE company_id = ${companyId} AND id = ${Number(row.methodVersionId)}
      AND effective_week <= ${weekStart}::date
  `)
  );
  if (!method || method.method !== "weekly_flat") conflict("Saved weekly flat method does not belong to this factory");
  const worker = firstRow(
    await tx.execute(sql`
    SELECT id FROM factory_workers WHERE company_id = ${companyId} AND id = ${workerId}
  `)
  );
  if (!worker) conflict("Worker no longer belongs to the factory");
  return {
    reviewId: Number(row.id),
    workerId,
    weekStart,
    weekEnd: String(row.weekEnd),
    amount: approvedAmount,
    status: String(row.status),
    workerName: String(row.workerName),
  };
}
export async function currentWeeklyClaimTx(tx: DbTransaction, companyId: number, reviewId: number) {
  return firstRow(
    await tx.execute(sql`
    SELECT id, status, bonus_amount::text AS amount, payment_date::text AS "paymentDate",
      cash_ledger_account_id AS "cashAccountId",
      payment_voucher_id AS "voucherId", currency_code AS currency
    FROM factory_target_bonus_weekly_payments
    WHERE company_id = ${companyId} AND review_id = ${reviewId}
    FOR UPDATE
  `)
  );
}
async function hasConflictingBonusTx(
  tx: DbTransaction,
  companyId: number,
  workerId: number,
  start: string,
  end: string
) {
  const reviewed = firstRow(
    await tx.execute(sql`
    SELECT 1 FROM factory_target_bonus_reviews
    WHERE company_id = ${companyId} AND worker_id = ${workerId}
      AND production_date BETWEEN ${start}::date AND ${end}::date LIMIT 1
  `)
  );
  const category = firstRow(
    await tx.execute(sql`
    SELECT 1 FROM factory_target_bonus_category_reviews
    WHERE company_id = ${companyId} AND worker_id = ${workerId}
      AND production_date BETWEEN ${start}::date AND ${end}::date LIMIT 1
  `)
  );
  const productionPayroll = firstRow(
    await tx.execute(sql`
    SELECT 1 FROM factory_production_bonus_allocations a
    JOIN factory_production_bonus_runs run ON run.id = a.run_id
      AND run.company_id = a.company_id
    WHERE a.company_id = ${companyId} AND a.worker_id = ${workerId}
      AND run.production_date BETWEEN ${start}::date AND ${end}::date
      AND a.amount > 0 AND (a.decision_status = 'APPROVED' OR a.payroll_id IS NOT NULL)
    LIMIT 1
  `)
  );
  const salary = firstRow(
    await tx.execute(sql`
    SELECT 1 FROM factory_payrolls p
    WHERE p.company_id = ${companyId} AND p.worker_id = ${workerId}
      AND p.period_start <= ${end}::date AND p.period_end >= ${start}::date
      AND p.status IN ('APPROVED','PAID') LIMIT 1
  `)
  );
  const dailyPayment = firstRow(
    await tx.execute(sql`
    SELECT 1 FROM factory_target_bonus_payments p
    WHERE p.company_id = ${companyId} AND p.worker_id = ${workerId}
      AND p.production_date BETWEEN ${start}::date AND ${end}::date
    LIMIT 1
  `)
  );
  return Boolean(reviewed || category || productionPayroll || salary || dailyPayment);
}

export type ReviewedWeek = Awaited<ReturnType<typeof reviewedWeekTx>>;

/** Refuses a week that was paid by hand, is not approved, has not ended, or overlaps another bonus or payroll. */
export async function assertPayableWeekTx(
  tx: DbTransaction,
  companyId: number,
  review: ReviewedWeek,
  paymentDate: string
): Promise<void> {
  const manualBonus = firstRow(
    await tx.execute(sql`
        SELECT 1 FROM factory_target_bonus_manual_payments
        WHERE company_id=${companyId} AND worker_id=${review.workerId}
          AND week_start=${review.weekStart}::date AND status='POSTED' LIMIT 1
      `)
  );
  if (manualBonus)
    conflict(
      "A manual bonus was already paid for this worker/week; reconcile before paying the calculated weekly bonus"
    );
  if (review.status !== "approved") conflict("Only approved weekly bonuses can be paid");
  if (paymentDate < review.weekEnd) conflict("Weekly bonus payment cannot predate the end of production week");
  if (await hasConflictingBonusTx(tx, companyId, review.workerId, review.weekStart, review.weekEnd))
    conflict("Another reviewed or paid bonus/payroll overlaps this worker/week; reconcile first");
}

function validatePaymentSnapshot(snapshot: unknown) {
  if (!snapshot || typeof snapshot !== "object" || Array.isArray(snapshot))
    conflict("Weekly review source snapshot is missing");
}
