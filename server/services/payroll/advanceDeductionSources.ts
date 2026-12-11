import { and, eq, inArray, sql } from "drizzle-orm";
import {
  erpPayrollRunItems,
  erpPayrollRuns,
  salaryAdvanceDeductionSources,
  salaryAdvanceDeductions,
  salaryAdvances,
} from "@shared/schema";
import { db, type DatabaseOrTransaction, type DbTransaction } from "../../db";
import { sumMoney, toMoney } from "../../lib/money";
import { assertTransactionCompanyScope } from "../security/transactionCompanyScope";
import { writeAuditEvent } from "../audit";
import { companyBusinessDate } from "../accounting/companyBusinessDate";
import { companyClosedThroughTx } from "../accounting/voucherCorrectionHelpers";
import { PayrollServiceError } from "./payrollServiceError";

type Money = ReturnType<typeof toMoney>;

/**
 * Permanent payroll-run linkage of salary-advance deductions.
 *
 * Legacy deductions carry only a payroll month. They are never attributed to a
 * run by month alone: migration 0078 linked only provable cases, and every
 * other row waits for an authorized reviewer to choose its source here.
 */
export type DeductionSourceKind = "payroll" | "manual" | "correction";
export const DEDUCTION_REVIEW_REQUIRED = "ADVANCE_DEDUCTION_REVIEW_REQUIRED";

export function reviewRequired(message: string): never {
  throw Object.assign(new PayrollServiceError(409, message), { code: DEDUCTION_REVIEW_REQUIRED });
}

export async function recordDeductionSourceTx(
  tx: DbTransaction,
  input: {
    companyId: number;
    employeeId: number;
    deductionId: number;
    kind: DeductionSourceKind;
    runId?: number | null;
    runItemId?: number | null;
    correctionRevision?: number | null;
    correctsDeductionId?: number | null;
    evidence: string;
    linkedBy: string;
    reason?: string | null;
  }
) {
  await tx.insert(salaryAdvanceDeductionSources).values({
    deductionId: input.deductionId,
    companyId: input.companyId,
    employeeId: input.employeeId,
    sourceKind: input.kind,
    payrollRunId: input.runId ?? null,
    payrollRunItemId: input.runItemId ?? null,
    correctionRevision: input.correctionRevision ?? null,
    correctsDeductionId: input.correctsDeductionId ?? null,
    evidence: input.evidence,
    linkedBy: input.linkedBy,
    reason: input.reason ?? null,
  });
}

export type RunAdvanceDeduction = {
  id: number;
  salaryAdvanceId: number;
  amount: string;
  kind: DeductionSourceKind;
  runItemId: number;
  employeeId: number;
};

type RunItem = typeof erpPayrollRunItems.$inferSelect;
type UnlinkedDeduction = { id: number; salaryAdvanceId: number; amount: string };
type RunLinkContext = {
  executor: DatabaseOrTransaction;
  companyId: number;
  runId: number;
  run: typeof erpPayrollRuns.$inferSelect;
  lock: boolean | undefined;
  byEmployee: Map<number, RunAdvanceDeduction[]>;
};

async function readUnlinkedMonthDeductions(ctx: RunLinkContext, employeeId: number, month: string) {
  const { executor, companyId } = ctx;
  const pending = await executor.execute(sql`
      SELECT d.id, d.salary_advance_id AS "salaryAdvanceId", d.deduction_amount::text AS amount
      FROM salary_advance_deductions d JOIN salary_advances a ON a.id=d.salary_advance_id
      WHERE a.company_id=${companyId} AND a.employee_id=${employeeId} AND d.payroll_month=${month}
        AND NOT EXISTS (SELECT 1 FROM salary_advance_deduction_sources s WHERE s.deduction_id=d.id)
      ORDER BY d.id ${ctx.lock ? sql`FOR UPDATE OF d` : sql``}`);
  return pending.rows as unknown as UnlinkedDeduction[];
}

/** The same deterministic rule as migration 0078's backfill: the month's
 * unattributed rows belong to this run only when it is the sole paid run
 * of the month that withheld an advance deduction for the employee and
 * they add up exactly to what it still lacks. Returns whether it linked. */
async function linkSolePaidRunDeductionsTx(
  ctx: RunLinkContext,
  item: RunItem,
  unlinked: UnlinkedDeduction[],
  amounts: { linked: Money; withheld: Money; month: string }
) {
  const { executor, companyId, runId, byEmployee } = ctx;
  const { linked, withheld, month } = amounts;
  const others = await executor.execute(sql`
        SELECT 1 FROM erp_payroll_runs r JOIN erp_payroll_run_items i ON i.run_id=r.id
        WHERE r.company_id=${companyId} AND r.status='PAID' AND r.id<>${runId}
          AND to_char(r.date::date,'YYYY-MM')=${month} AND i.employee_id=${item.employeeId} AND i.deduction>0 LIMIT 1`);
  if (
    others.rows.length ||
    !sumMoney(unlinked.map((u) => u.amount))
      .plus(linked)
      .eq(withheld)
  )
    return false;
  const tx = executor as DbTransaction;
  for (const u of unlinked) {
    await recordDeductionSourceTx(tx, {
      companyId,
      employeeId: item.employeeId,
      deductionId: u.id,
      kind: "payroll",
      runId,
      runItemId: item.id,
      evidence: `Sole paid run of ${month} withholding ${withheld.toFixed(2)}; unattributed rows match exactly`,
      linkedBy: "system:deterministic-link",
    });
    byEmployee.set(item.employeeId, [
      ...(byEmployee.get(item.employeeId) ?? []),
      { ...u, kind: "payroll", runItemId: item.id, employeeId: item.employeeId },
    ]);
  }
  return true;
}

async function checkRunItemDeductionsTx(ctx: RunLinkContext, item: RunItem) {
  const { run, runId, byEmployee } = ctx;
  const withheld = toMoney(item.deduction);
  const linked = sumMoney(
    (byEmployee.get(item.employeeId) ?? [])
      .filter((r) => r.kind === "payroll" && r.runItemId === item.id)
      .map((r) => r.amount)
  );
  if (linked.eq(withheld)) return;
  const month = run.date.slice(0, 7);
  const unlinked = await readUnlinkedMonthDeductions(ctx, item.employeeId, month);
  if (
    unlinked.length &&
    ctx.lock &&
    run.status === "PAID" &&
    !linked.gt(withheld) &&
    (await linkSolePaidRunDeductionsTx(ctx, item, unlinked, { linked, withheld, month }))
  )
    return;
  // A legacy run could withhold more than the outstanding advances it found
  // (the old code dropped the excess silently). That is provable only when
  // no unattributed deduction of the employee exists in the run's month.
  if (unlinked.length || linked.gt(withheld)) {
    reviewRequired(
      `The advance deduction of ${item.employeeName} in payroll run #${runId} (${withheld.toFixed(2)}) is not fully linked to recorded deductions (${linked.toFixed(2)}). Resolve it in Payroll > Advance deduction review.`
    );
  }
}

/**
 * Every advance deduction recorded for one payroll run, through its
 * permanent source links (original payroll rows and later corrections).
 * Throws when any item's withheld advance deduction is not fully linked:
 * month-only evidence is never used to choose rows.
 */
export async function runAdvanceDeductionsTx(
  executor: DatabaseOrTransaction,
  companyId: number,
  runId: number,
  options: { lock?: boolean } = {}
): Promise<Map<number, RunAdvanceDeduction[]>> {
  const items = await executor
    .select()
    .from(erpPayrollRunItems)
    .where(eq(erpPayrollRunItems.runId, runId))
    .orderBy(erpPayrollRunItems.id);
  const result = await executor.execute(sql`
    SELECT d.id, d.salary_advance_id AS "salaryAdvanceId", d.deduction_amount::text AS amount,
      s.source_kind AS kind, s.payroll_run_item_id AS "runItemId", s.employee_id AS "employeeId"
    FROM salary_advance_deduction_sources s
    JOIN salary_advance_deductions d ON d.id=s.deduction_id
    WHERE s.company_id=${companyId} AND s.payroll_run_id=${runId}
    ORDER BY d.id
    ${options.lock ? sql`FOR UPDATE OF d` : sql``}
  `);
  const rows = result.rows as unknown as RunAdvanceDeduction[];
  const byEmployee = new Map<number, RunAdvanceDeduction[]>();
  for (const row of rows) byEmployee.set(row.employeeId, [...(byEmployee.get(row.employeeId) ?? []), row]);
  const [run] = await executor
    .select()
    .from(erpPayrollRuns)
    .where(and(eq(erpPayrollRuns.id, runId), eq(erpPayrollRuns.companyId, companyId)));
  if (!run) throw new PayrollServiceError(404, "Payroll run not found");
  const ctx: RunLinkContext = { executor, companyId, runId, run, lock: options.lock, byEmployee };
  for (const item of items) await checkRunItemDeductionsTx(ctx, item);
  return byEmployee;
}

/** Undo of a paid run in an open period: restores exactly the run's own
 * deductions (never other runs' or manual deductions of the same month). */
export async function restoreRunAdvanceDeductionsTx(tx: DbTransaction, companyId: number, runId: number) {
  const byEmployee = await runAdvanceDeductionsTx(tx, companyId, runId, { lock: true });
  const rows = [...byEmployee.values()].flat();
  if (rows.some((r) => r.kind === "correction")) {
    reviewRequired("This payroll run has posted deduction corrections; use the closed payroll correction workflow.");
  }
  const advanceIds = [...new Set(rows.map((r) => r.salaryAdvanceId))];
  if (!advanceIds.length) return 0;
  const advances = await tx
    .select()
    .from(salaryAdvances)
    .where(and(eq(salaryAdvances.companyId, companyId), inArray(salaryAdvances.id, advanceIds)))
    .orderBy(salaryAdvances.id)
    .for("update");
  for (const advance of advances) {
    const restored = sumMoney(rows.filter((r) => r.salaryAdvanceId === advance.id).map((r) => r.amount));
    const next = toMoney(advance.remainingBalance).plus(restored);
    if (next.gt(advance.amount)) reviewRequired("Restoring this run's deductions would exceed the original advance.");
    await tx
      .update(salaryAdvances)
      .set({ remainingBalance: next.toFixed(2), fullyPaid: !next.gt(0) })
      .where(and(eq(salaryAdvances.companyId, companyId), eq(salaryAdvances.id, advance.id)));
  }
  await tx.delete(salaryAdvanceDeductions).where(
    inArray(
      salaryAdvanceDeductions.id,
      rows.map((r) => r.id)
    )
  );
  return rows.length;
}

export type DeductionReviewQueue = {
  unlinked: {
    deductionId: number;
    salaryAdvanceId: number;
    employeeId: number;
    employeeName: string | null;
    payrollMonth: string;
    amount: string;
    createdAt: string;
    candidates: { runId: number; runItemId: number; runDate: string; withheld: string; linked: string }[];
  }[];
  shortfalls: {
    runId: number;
    runItemId: number;
    employeeId: number;
    employeeName: string;
    runDate: string;
    withheld: string;
    linked: string;
  }[];
};

/** Rows an authorized reviewer must attribute before historical deduction
 * corrections or run reversals of those payroll runs are possible. */
export async function readDeductionReviewQueue(
  source: DatabaseOrTransaction | undefined,
  companyId: number
): Promise<DeductionReviewQueue> {
  const executor = source ?? db;
  const unlinked = await executor.execute(sql`
    SELECT d.id AS "deductionId", d.salary_advance_id AS "salaryAdvanceId", a.employee_id AS "employeeId", btrim(concat_ws(' ',e.first_name,e.last_name)) AS "employeeName",
      d.payroll_month AS "payrollMonth", d.deduction_amount::text AS amount, d.created_at::text AS "createdAt",
      COALESCE((SELECT json_agg(json_build_object('runId',r.id,'runItemId',i.id,'runDate',r.date,'withheld',i.deduction::text,
        'linked',COALESCE((SELECT sum(dd.deduction_amount) FROM salary_advance_deduction_sources ss JOIN salary_advance_deductions dd ON dd.id=ss.deduction_id
          WHERE ss.payroll_run_item_id=i.id AND ss.source_kind='payroll'),0)::text) ORDER BY r.date,r.id)
        FROM erp_payroll_runs r JOIN erp_payroll_run_items i ON i.run_id=r.id
        WHERE r.company_id=a.company_id AND r.status='PAID' AND i.employee_id=a.employee_id AND i.deduction>0
          AND left(r.date::text,7)=d.payroll_month),'[]'::json) AS candidates
    FROM salary_advance_deductions d
    JOIN salary_advances a ON a.id=d.salary_advance_id
    LEFT JOIN employees e ON e.id=a.employee_id AND e.company_id=a.company_id
    WHERE a.company_id=${companyId}
      AND NOT EXISTS (SELECT 1 FROM salary_advance_deduction_sources s WHERE s.deduction_id=d.id)
    ORDER BY d.payroll_month, a.employee_id, d.id
  `);
  const shortfalls = await executor.execute(sql`
    SELECT r.id AS "runId", i.id AS "runItemId", i.employee_id AS "employeeId", i.employee_name AS "employeeName", r.date AS "runDate",
      i.deduction::text AS withheld,
      COALESCE((SELECT sum(d.deduction_amount) FROM salary_advance_deduction_sources s JOIN salary_advance_deductions d ON d.id=s.deduction_id
        WHERE s.payroll_run_item_id=i.id AND s.source_kind='payroll'),0)::text AS linked
    FROM erp_payroll_runs r JOIN erp_payroll_run_items i ON i.run_id=r.id
    WHERE r.company_id=${companyId} AND r.status='PAID' AND i.deduction>0
      AND COALESCE((SELECT sum(d.deduction_amount) FROM salary_advance_deduction_sources s JOIN salary_advance_deductions d ON d.id=s.deduction_id
        WHERE s.payroll_run_item_id=i.id AND s.source_kind='payroll'),0)<>i.deduction
    ORDER BY r.date, r.id, i.id
  `);
  return {
    unlinked: unlinked.rows as unknown as DeductionReviewQueue["unlinked"],
    shortfalls: shortfalls.rows as unknown as DeductionReviewQueue["shortfalls"],
  };
}

export type DeductionReviewDecision =
  | { deductionId: number; kind: "payroll" | "manual"; runItemId?: number | null }
  | { kind: "missing"; runItemId: number; salaryAdvanceId: number; amount: string };

type ReviewActor = { userId: string; username: string; role: string };
type LinkDecision = Extract<DeductionReviewDecision, { deductionId: number }>;
type MissingDecision = Extract<DeductionReviewDecision, { kind: "missing" }>;
type ReviewContext = { tx: DbTransaction; companyId: number; actor: ReviewActor; reason: string };
type PaidRunItem = Awaited<ReturnType<typeof paidRunItemTx>>;

function reviewReasonOf(actor: ReviewActor, rawReason: string, decisions: DeductionReviewDecision[]) {
  const reason = rawReason?.trim();
  if (!["Admin", "Owner", "Developer"].includes(actor.role) || !actor.userId) {
    throw new PayrollServiceError(403, "Only an authorized administrator can attribute historical deductions.");
  }
  if (!reason || reason.length > 1000) throw new PayrollServiceError(400, "A review reason is required.");
  if (!decisions.length || decisions.length > 500) throw new PayrollServiceError(400, "Choose at least one deduction.");
  return reason;
}

async function lockReviewedDeductionsTx(tx: DbTransaction, companyId: number, ids: number[]) {
  if (new Set(ids).size !== ids.length) throw new PayrollServiceError(400, "Choose each deduction once.");
  const rows = ids.length
    ? await tx
        .select({
          id: salaryAdvanceDeductions.id,
          month: salaryAdvanceDeductions.payrollMonth,
          employeeId: salaryAdvances.employeeId,
        })
        .from(salaryAdvanceDeductions)
        .innerJoin(salaryAdvances, eq(salaryAdvances.id, salaryAdvanceDeductions.salaryAdvanceId))
        .where(and(eq(salaryAdvances.companyId, companyId), inArray(salaryAdvanceDeductions.id, ids)))
        .for("update")
    : [];
  if (rows.length !== ids.length) throw new PayrollServiceError(404, "A deduction was not found in this company.");
  return rows;
}

async function paidRunItemTx(tx: DbTransaction, companyId: number, runItemId: unknown) {
  if (!Number.isSafeInteger(runItemId)) throw new PayrollServiceError(400, "Choose the payroll run item.");
  const [item] = await tx
    .select({
      id: erpPayrollRunItems.id,
      runId: erpPayrollRuns.id,
      date: erpPayrollRuns.date,
      employeeId: erpPayrollRunItems.employeeId,
      withheld: erpPayrollRunItems.deduction,
    })
    .from(erpPayrollRunItems)
    .innerJoin(erpPayrollRuns, eq(erpPayrollRuns.id, erpPayrollRunItems.runId))
    .where(
      and(
        eq(erpPayrollRunItems.id, runItemId as number),
        eq(erpPayrollRuns.companyId, companyId),
        eq(erpPayrollRuns.status, "PAID")
      )
    );
  if (!item) throw new PayrollServiceError(409, "The payroll item is not a paid run of this company.");
  return item;
}

async function linkReviewedDeductionTx(
  ctx: ReviewContext,
  decision: LinkDecision,
  row: { id: number; month: string; employeeId: number }
) {
  const { tx, companyId, actor, reason } = ctx;
  let runId: number | null = null;
  if (decision.kind === "payroll") {
    const item = await paidRunItemTx(tx, companyId, decision.runItemId);
    if (item.employeeId !== row.employeeId)
      throw new PayrollServiceError(409, "The payroll item belongs to another employee.");
    if (item.date.slice(0, 7) !== row.month)
      throw new PayrollServiceError(409, "The payroll run is not in the deduction's payroll month.");
    runId = item.runId;
  } else if (decision.kind !== "manual") {
    throw new PayrollServiceError(400, "Choose payroll or manual.");
  }
  await recordDeductionSourceTx(tx, {
    companyId,
    employeeId: row.employeeId,
    deductionId: row.id,
    kind: decision.kind,
    runId,
    runItemId: decision.kind === "payroll" ? decision.runItemId! : null,
    evidence: `reviewed allocation by ${actor.username}`,
    linkedBy: actor.userId,
    reason,
  });
}

/** Lock the chosen advance and prove the missing amount fits its open
 * balance; returns the advance and its balance after the missing row. */
async function missingDeductionBalanceTx(
  ctx: ReviewContext,
  decision: MissingDecision,
  item: PaidRunItem,
  amount: Money
) {
  const { tx, companyId } = ctx;
  const [advance] = await tx
    .select()
    .from(salaryAdvances)
    .where(and(eq(salaryAdvances.companyId, companyId), eq(salaryAdvances.id, decision.salaryAdvanceId)))
    .for("update");
  if (!advance || advance.employeeId !== item.employeeId)
    throw new PayrollServiceError(409, "Choose an advance of the payroll item's employee.");
  const pending =
    await tx.execute(sql`SELECT 1 FROM salary_advance_deductions d JOIN salary_advances a ON a.id=d.salary_advance_id
      WHERE a.company_id=${companyId} AND a.employee_id=${item.employeeId} AND d.payroll_month=${item.date.slice(0, 7)}
        AND NOT EXISTS (SELECT 1 FROM salary_advance_deduction_sources s WHERE s.deduction_id=d.id) LIMIT 1`);
  if (pending.rows.length)
    throw new PayrollServiceError(409, "Attribute the employee's unlinked deductions of that month first.");
  const recorded = await tx.execute(
    sql`SELECT COALESCE(sum(deduction_amount),0)::text AS total FROM salary_advance_deductions WHERE salary_advance_id=${advance.id}`
  );
  const remaining = toMoney(advance.amount)
    .minus(String(recorded.rows[0]?.total ?? "0"))
    .minus(amount);
  if (remaining.lt(0)) throw new PayrollServiceError(409, "The missing deduction exceeds the advance's open balance.");
  return { advance, remaining };
}

// A paid item withheld an advance amount that was never recorded against
// an advance (legacy payment crash or silently dropped excess). Record it
// now, dated in the current open period, linked to that payroll item.
async function recordMissingDeductionTx(ctx: ReviewContext, decision: MissingDecision) {
  const { tx, companyId, actor, reason } = ctx;
  const item = await paidRunItemTx(tx, companyId, decision.runItemId);
  const amount = toMoney(decision.amount);
  if (!/^\d+(\.\d{1,2})?$/.test(String(decision.amount)) || !amount.gt(0))
    throw new PayrollServiceError(400, "Enter the missing deduction in exact cents.");
  const { advance, remaining } = await missingDeductionBalanceTx(ctx, decision, item, amount);
  const date = await companyBusinessDate(companyId, tx);
  const through = await companyClosedThroughTx(tx, companyId);
  if (through && date <= through) throw new PayrollServiceError(409, "There is no current open accounting date.");
  const [row] = await tx
    .insert(salaryAdvanceDeductions)
    .values({
      salaryAdvanceId: advance.id,
      payrollMonth: item.date.slice(0, 7),
      deductionAmount: amount.toFixed(2),
      createdAt: new Date(`${date}T12:00:00Z`),
    })
    .returning({ id: salaryAdvanceDeductions.id });
  await recordDeductionSourceTx(tx, {
    companyId,
    employeeId: item.employeeId,
    deductionId: row.id,
    kind: "payroll",
    runId: item.runId,
    runItemId: item.id,
    evidence: `reviewed: amount withheld by payroll run #${item.runId} but not recorded; recorded on ${date}`,
    linkedBy: actor.userId,
    reason,
  });
  await tx
    .update(salaryAdvances)
    .set({ remainingBalance: remaining.toFixed(2), fullyPaid: !remaining.gt(0) })
    .where(and(eq(salaryAdvances.companyId, companyId), eq(salaryAdvances.id, advance.id)));
}

/** Record reviewed sources for legacy deductions. Evidence only: no amount,
 * balance, voucher or payroll row changes, so a locked period is unaffected. */
export async function resolveDeductionReviewTx(
  tx: DbTransaction,
  input: {
    companyId: number;
    actor: ReviewActor;
    reason: string;
    decisions: DeductionReviewDecision[];
  }
) {
  const { companyId, actor, decisions } = input;
  const reason = reviewReasonOf(actor, input.reason, decisions);
  await assertTransactionCompanyScope(tx, companyId);
  const links = decisions.filter((d): d is LinkDecision => d.kind !== "missing");
  const missing = decisions.filter((d): d is MissingDecision => d.kind === "missing");
  const ids = links.map((d) => d.deductionId);
  const rows = await lockReviewedDeductionsTx(tx, companyId, ids);
  const ctx: ReviewContext = { tx, companyId, actor, reason };
  for (const decision of links)
    await linkReviewedDeductionTx(
      ctx,
      decision,
      rows.find((r) => r.id === decision.deductionId)!
    );
  for (const decision of missing) await recordMissingDeductionTx(ctx, decision);
  await writeAuditEvent(
    {
      companyId,
      userId: actor.userId,
      username: actor.username,
      action: "settings_change",
      tableName: "salary_advance_deduction_sources",
      recordId: ids[0] ?? missing[0]?.runItemId ?? 0,
      reason,
      changes: { reviewedDeductionSources: { new: decisions } },
    },
    tx
  );
  return { linked: decisions.length };
}
