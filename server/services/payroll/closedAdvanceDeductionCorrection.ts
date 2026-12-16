import { and, eq, inArray } from "drizzle-orm";
import { salaryAdvanceDeductions, salaryAdvances } from "@shared/schema";
import type { DbTransaction } from "../../db";
import { MoneyDecimal, sumMoney, toMoney } from "../../lib/money";
import { sourceRefuse, type SourceActor } from "../accounting/managementSourceRevisions";
import { companyClosedThroughTx } from "../accounting/voucherCorrection";
import { companyBusinessDate } from "../accounting/companyBusinessDate";
import { writeAuditEvent } from "../audit";
import { recordDeductionSourceTx, type RunAdvanceDeduction } from "./advanceDeductionSources";
import {
  type ReassignInput,
  beginReassignmentTx,
  lockReassignableDeductionTx,
  lockReassignTargetTx,
} from "./lockReassignableDeductionTx";

type Money = InstanceType<typeof MoneyDecimal>;
export type AdvanceAllocationInput = { salaryAdvanceId: number; amount: unknown };
export type AdvanceDeductionEvidence = {
  employeeId: number;
  before: string;
  after: string;
  allocations: { salaryAdvanceId: number; before: string; after: string; deductionId?: number }[];
};

function cents(value: unknown, label: string): Money {
  if ((typeof value !== "string" && typeof value !== "number") || !/^\d+(\.\d{1,2})?$/.test(String(value))) {
    sourceRefuse(`Enter an exact non-negative ${label}.`);
  }
  return new MoneyDecimal(String(value));
}

/** The dated timestamp of a correction row: noon of the open business date,
 * so the row's date is never moved into a locked day by a time-zone offset. */
const correctionTimestamp = (date: string) => new Date(`${date}T12:00:00Z`);

type SourceLink = Omit<Parameters<typeof recordDeductionSourceTx>[1], "deductionId" | "kind">;
type AdvanceRow = typeof salaryAdvances.$inferSelect;

/** Insert one signed, dated correction row on an advance, record its source
 * and bring the advance balance in line with the new deducted total. */
async function writeCorrectionDeductionTx(
  tx: DbTransaction,
  p: { advance: AdvanceRow; payrollMonth: string; change: Money; deducted: Money; date: string; source: SourceLink }
) {
  const [row] = await tx
    .insert(salaryAdvanceDeductions)
    .values({
      salaryAdvanceId: p.advance.id,
      payrollMonth: p.payrollMonth,
      deductionAmount: p.change.toFixed(2),
      createdAt: correctionTimestamp(p.date),
    })
    .returning({ id: salaryAdvanceDeductions.id });
  await recordDeductionSourceTx(tx, { ...p.source, deductionId: row.id, kind: "correction" });
  const remaining = toMoney(p.advance.amount).minus(p.deducted);
  await tx
    .update(salaryAdvances)
    .set({ remainingBalance: remaining.toFixed(2), fullyPaid: !remaining.gt(0) })
    .where(and(eq(salaryAdvances.companyId, p.source.companyId), eq(salaryAdvances.id, p.advance.id)));
  return row.id;
}

function planExplicitAllocation(
  current: Map<number, Money>,
  after: Money,
  explicit: AdvanceAllocationInput[]
): Map<number, Money> {
  const target = new Map<number, Money>();
  for (const allocation of explicit) {
    if (!Number.isSafeInteger(allocation.salaryAdvanceId) || target.has(allocation.salaryAdvanceId)) {
      sourceRefuse("Choose each salary advance once.");
    }
    target.set(allocation.salaryAdvanceId, cents(allocation.amount, "advance allocation"));
  }
  for (const id of current.keys()) if (!target.has(id)) target.set(id, new MoneyDecimal(0));
  if (!sumMoney([...target.values()]).eq(after))
    sourceRefuse("Advance allocations must add up to the corrected deduction.");
  return target;
}

/**
 * Plan the per-advance deduction change of one employee in one payroll run.
 * Only provable allocations are automatic: a decrease on a single advance, or
 * an increase when exactly one of the employee's advances has an open balance.
 * Anything else needs explicit reviewed allocations, never a FIFO guess.
 */
export function planAdvanceAllocation(input: {
  current: Map<number, Money>;
  after: Money;
  explicit?: AdvanceAllocationInput[];
  openAdvances: { id: number; open: Money }[];
}): Map<number, Money> {
  const before = sumMoney([...input.current.values()]);
  if (input.explicit) return planExplicitAllocation(input.current, input.after, input.explicit);
  const target = new Map<number, Money>();
  for (const [id, amount] of input.current) target.set(id, amount);
  const delta = input.after.minus(before);
  if (delta.isZero()) return target;
  if (delta.lt(0)) {
    const used = [...input.current].filter(([, amount]) => amount.gt(0));
    if (used.length !== 1)
      sourceRefuse("This deduction was split across several advances; choose the corrected allocation per advance.");
    target.set(used[0][0], used[0][1].plus(delta));
    return target;
  }
  const open = input.openAdvances.filter((a) => a.open.gt(0));
  if (open.length !== 1) sourceRefuse("Choose which salary advance the additional deduction repays.");
  target.set(open[0].id, (target.get(open[0].id) ?? new MoneyDecimal(0)).plus(delta));
  return target;
}

type AdvanceCorrectionInput = {
  companyId: number;
  runId: number;
  runItemId: number;
  employeeId: number;
  payrollMonth: string;
  rows: RunAdvanceDeduction[];
  after: Money;
  explicit?: AdvanceAllocationInput[];
  revision: number;
  date: string;
  actor: SourceActor;
  reason: string;
};

function currentAllocationOf(rows: RunAdvanceDeduction[]) {
  const current = new Map<number, Money>();
  for (const row of rows)
    current.set(
      row.salaryAdvanceId,
      (current.get(row.salaryAdvanceId) ?? new MoneyDecimal(0)).plus(toMoney(row.amount))
    );
  return current;
}

/** Validate and write one advance's allocation change; returns its evidence,
 * or null when the advance keeps its current allocation. */
async function applyAllocationChangeTx(
  tx: DbTransaction,
  input: AdvanceCorrectionInput,
  state: { advances: AdvanceRow[]; totals: Map<number, Money>; current: Map<number, Money> },
  advanceId: number,
  amount: Money
) {
  const advance = state.advances.find((a) => a.id === advanceId);
  if (!advance) sourceRefuse("A selected advance does not belong to this employee.");
  if (amount.lt(0)) sourceRefuse("An advance allocation cannot be negative.");
  const previous = state.current.get(advanceId) ?? new MoneyDecimal(0);
  const change = amount.minus(previous);
  if (change.isZero()) return null;
  const deducted = (state.totals.get(advanceId) ?? new MoneyDecimal(0)).plus(change);
  if (deducted.gt(advance.amount)) sourceRefuse("The corrected deduction would repay more than the advance amount.");
  if (deducted.lt(0)) sourceRefuse("The corrected deduction would reverse more than was deducted from the advance.");
  const deductionId = await writeCorrectionDeductionTx(tx, {
    advance,
    payrollMonth: input.payrollMonth,
    change,
    deducted,
    date: input.date,
    source: {
      companyId: input.companyId,
      employeeId: input.employeeId,
      runId: input.runId,
      runItemId: input.runItemId,
      correctionRevision: input.revision,
      evidence: `payroll run #${input.runId} correction revision ${input.revision}`,
      linkedBy: input.actor.userId,
      reason: input.reason,
    },
  });
  state.totals.set(advanceId, deducted);
  return { salaryAdvanceId: advanceId, before: previous.toFixed(2), after: amount.toFixed(2), deductionId };
}

/**
 * Apply a reviewed advance-deduction change for one run item, as signed
 * dated deduction rows linked to the run, item and correction revision.
 * Original deduction rows stay untouched. Balances follow the rows.
 */
export async function applyAdvanceDeductionCorrectionTx(
  tx: DbTransaction,
  input: AdvanceCorrectionInput
): Promise<AdvanceDeductionEvidence> {
  const { companyId, employeeId } = input;
  const current = currentAllocationOf(input.rows);
  const before = sumMoney([...current.values()]);
  const advances = await tx
    .select()
    .from(salaryAdvances)
    .where(and(eq(salaryAdvances.companyId, companyId), eq(salaryAdvances.employeeId, employeeId)))
    .orderBy(salaryAdvances.id)
    .for("update");
  const totals = await advanceDeductionTotalsTx(
    tx,
    advances.map((a) => a.id)
  );
  const openAdvances = advances.map((a) => ({ id: a.id, open: toMoney(a.amount).minus(totals.get(a.id) ?? 0) }));
  const target = planAdvanceAllocation({ current, after: input.after, explicit: input.explicit, openAdvances });
  const evidence: AdvanceDeductionEvidence = {
    employeeId,
    before: before.toFixed(2),
    after: input.after.toFixed(2),
    allocations: [],
  };
  for (const [advanceId, amount] of [...target].sort(([a], [b]) => a - b)) {
    const allocation = await applyAllocationChangeTx(tx, input, { advances, totals, current }, advanceId, amount);
    if (allocation) evidence.allocations.push(allocation);
  }
  return evidence;
}

async function advanceDeductionTotalsTx(tx: DbTransaction, advanceIds: number[]) {
  const totals = new Map<number, Money>();
  if (!advanceIds.length) return totals;
  const rows = await tx
    .select({ id: salaryAdvanceDeductions.salaryAdvanceId, amount: salaryAdvanceDeductions.deductionAmount })
    .from(salaryAdvanceDeductions)
    .where(inArray(salaryAdvanceDeductions.salaryAdvanceId, advanceIds));
  for (const row of rows) totals.set(row.id, (totals.get(row.id) ?? new MoneyDecimal(0)).plus(toMoney(row.amount)));
  return totals;
}

/**
 * Move one historical deduction to the advance it actually repaid. The
 * original row stays; a dated pair (minus on the wrong advance, plus on the
 * right one) is recorded in the current open period. Payroll deductions stay
 * with the employee whose pay was withheld; a manual repayment may move to
 * another employee's advance. Net Position total is unchanged.
 */
export async function reassignAdvanceDeductionTx(tx: DbTransaction, input: ReassignInput) {
  const { companyId, actor } = input;
  const reason = await beginReassignmentTx(tx, input);
  const deduction = await lockReassignableDeductionTx(tx, companyId, input.deductionId);
  const { original, source } = deduction;
  const target = await lockReassignTargetTx(tx, companyId, input.targetAdvanceId, deduction);
  const through = await companyClosedThroughTx(tx, companyId);
  const date = await companyBusinessDate(companyId, tx);
  if (through && date <= through) sourceRefuse("There is no current open accounting date.");
  const amount = toMoney(original.amount);
  const [wrong] = await tx.select().from(salaryAdvances).where(eq(salaryAdvances.id, original.advanceId)).for("update");
  const totals = await advanceDeductionTotalsTx(tx, [wrong.id, target.id]);
  const targetDeducted = (totals.get(target.id) ?? new MoneyDecimal(0)).plus(amount);
  if (targetDeducted.gt(target.amount)) sourceRefuse("The target advance does not have enough open balance.");
  const created: number[] = [];
  for (const [advance, signed, employeeId] of [
    [wrong, amount.negated(), original.employeeId],
    [target, amount, target.employeeId],
  ] as const) {
    const deducted = (totals.get(advance.id) ?? new MoneyDecimal(0)).plus(signed);
    const rowId = await writeCorrectionDeductionTx(tx, {
      advance,
      payrollMonth: original.month,
      change: signed,
      deducted,
      date,
      source: {
        companyId,
        employeeId,
        runId: source.payrollRunId,
        runItemId: source.payrollRunItemId,
        correctsDeductionId: original.id,
        evidence: `reassignment of deduction #${original.id} from advance #${wrong.id} to advance #${target.id}`,
        linkedBy: actor.userId,
        reason,
      },
    });
    created.push(rowId);
  }
  await writeAuditEvent(
    {
      companyId,
      userId: actor.userId,
      username: actor.username,
      action: "adjust",
      tableName: "salary_advance_deductions",
      recordId: original.id,
      reason,
      changes: { reassignment: { old: { advanceId: wrong.id }, new: { advanceId: target.id, rows: created, date } } },
    },
    tx
  );
  return { date, deductionIds: created, amount: amount.toFixed(2) };
}
