import { and, eq, inArray, sql } from "drizzle-orm";
import {
  erpPayrollRunItems,
  erpPayrollRuns,
  salaryAdvanceDeductionSources,
  salaryAdvanceDeductions,
  salaryAdvances,
} from "@shared/schema";
import { type DatabaseOrTransaction, type DbTransaction } from "../../db";
import { sumMoney, toMoney } from "../../lib/money";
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
