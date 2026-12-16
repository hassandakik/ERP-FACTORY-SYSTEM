import { and, eq } from "drizzle-orm";
import { erpPayrollRuns, erpPayrollRunItems, factoryWorkerDeductions } from "@shared/schema";
import { db, type DbTransaction, type DatabaseOrTransaction } from "../../db";
import { toMoney, parseMoneyInput, sumMoney } from "../../lib/money";
import { postErpVoucherTx, type ErpVoucherLine } from "../accounting/erp-voucher-posting/erpVoucherPosting";
import { payrollDeductionOf } from "./payrollRunItems";
import { reviewWorkerDeductionRefund } from "./closedWorkerDeductionRefund";
import {
  beginSourceCorrection,
  readSourceRevisions,
  checkSourceRevision,
  recordSourceRevision,
  MANAGEMENT_SOURCE_MODULE,
  sourceRefuse,
  type SourceActor,
} from "../accounting/managementSourceRevisions";
import { companyClosedThroughTx } from "../accounting/voucherCorrection";
import { runAdvanceDeductionsTx, type RunAdvanceDeduction } from "./advanceDeductionSources";
import {
  applyAdvanceDeductionCorrectionTx,
  type AdvanceAllocationInput,
  type AdvanceDeductionEvidence,
} from "./closedAdvanceDeductionCorrection";
import {
  lockPaidClosedRunTx,
  lockOriginalRunItemsTx,
  lockOriginalPaymentVoucherTx,
  resolveFundingAccountsTx,
  readBalancedOriginalEntriesTx,
  verifyOriginalPayrollJournalTx,
  buildPayrollCorrectionLines,
} from "./closedPayrollCorrectionEvidence";
import { defined } from "@shared/defined";
type Item = typeof erpPayrollRunItems.$inferSelect;
type Run = typeof erpPayrollRuns.$inferSelect;
type Money = ReturnType<typeof toMoney>;
type WorkerDeductionEvidence = { employeeId: number; sourceIds: number[]; before: string; after: string };
type Payload = {
  items: Item[];
  paymentAccountId: number;
  totalNet: string;
  totalBase: string;
  delta: string;
  settlement?: "payment-account" | "net-zero";
  workerDeductionEvidence?: WorkerDeductionEvidence[];
  advanceDeductionEvidence?: AdvanceDeductionEvidence[];
};
type CorrectionItemInput = {
  employeeId: number;
  baseSalary: unknown;
  payrollDeduction?: unknown;
  advanceDeduction?: unknown;
  advanceAllocations?: AdvanceAllocationInput[];
};
type RequestedItem = {
  base: Money;
  worker: Money | undefined;
  advance: Money | undefined;
  allocations: AdvanceAllocationInput[] | undefined;
};
type ItemCorrectionContext = {
  tx: DbTransaction;
  companyId: number;
  runId: number;
  run: Run;
  original: Item[];
  revision: number;
  date: string;
  actor: SourceActor;
  reason: string;
  runRows: Map<number, RunAdvanceDeduction[]> | null;
  workerDeductionEvidence: WorkerDeductionEvidence[];
  advanceDeductionEvidence: AdvanceDeductionEvidence[];
};
const exact = (value: unknown) => {
  if ((typeof value !== "string" && typeof value !== "number") || !/^\d+(\.\d+)?$/.test(String(value)))
    sourceRefuse("Enter an exact salary amount.");
  const n = parseMoneyInput(value);
  if (!n || n.lt(0) || !n.eq(n.toDecimalPlaces(2))) sourceRefuse("Salary must be non-negative USD cents.");
  return n;
};
const exactOptional = (value: unknown) => (value === undefined ? undefined : exact(value));
export async function payrollCorrectionState(
  executor: DatabaseOrTransaction,
  companyId: number,
  runId: number,
  items: Item[]
) {
  const revisions = await readSourceRevisions<Payload>(executor, companyId, "payroll", runId);
  return {
    revision: revisions.at(-1)?.revision ?? 0,
    items: revisions.at(-1)?.payload.items ?? items,
    paymentAccountId: revisions.at(-1)?.payload.paymentAccountId ?? null,
    revisions,
  };
}
function readRequestedItems(items: CorrectionItemInput[], old: Item[]) {
  const requested = new Map<number, RequestedItem>(
    items.map((i) => [
      i.employeeId,
      {
        base: exact(i.baseSalary),
        worker: exactOptional(i.payrollDeduction),
        advance: exactOptional(i.advanceDeduction),
        allocations: i.advanceAllocations,
      },
    ])
  );
  if (requested.size !== items.length || requested.size !== old.length || old.some((i) => !requested.has(i.employeeId)))
    sourceRefuse("Keep the original employee list; enter corrected salary for every worker.");
  return requested;
}
const originalItemOf = (ctx: ItemCorrectionContext, i: Item) =>
  defined(
    ctx.original.find((o) => o.employeeId === i.employeeId),
    `original payroll item for employee ${i.employeeId}`
  );
async function reviewWorkerDeductionChangeTx(ctx: ItemCorrectionContext, i: Item, previous: Money, worker: Money) {
  const originalItem = originalItemOf(ctx, i);
  const rows = await ctx.tx
    .select()
    .from(factoryWorkerDeductions)
    .where(
      and(
        eq(factoryWorkerDeductions.companyId, ctx.companyId),
        eq(factoryWorkerDeductions.workerId, i.employeeId),
        eq(factoryWorkerDeductions.erpPayrollRunId, ctx.runId),
        eq(factoryWorkerDeductions.applied, true)
      )
    )
    .orderBy(factoryWorkerDeductions.id)
    .for("update");
  const evidence = reviewWorkerDeductionRefund(
    payrollDeductionOf(originalItem).toFixed(2),
    previous.toFixed(2),
    worker.toFixed(2),
    rows.map((r) => ({ id: r.id, amount: r.amount }))
  );
  ctx.workerDeductionEvidence.push({ employeeId: i.employeeId, ...evidence });
}
async function correctAdvanceDeductionTx(
  ctx: ItemCorrectionContext,
  i: Item,
  previousAdvance: Money,
  advance: Money,
  explicit: AdvanceAllocationInput[] | undefined
) {
  // Exact run/item-linked deduction rows only; legacy month-only rows must
  // be attributed in the deduction review first.
  ctx.runRows ??= await runAdvanceDeductionsTx(ctx.tx, ctx.companyId, ctx.runId, { lock: true });
  const originalItem = originalItemOf(ctx, i);
  const rows = (ctx.runRows.get(i.employeeId) ?? []).filter((r) => r.runItemId === originalItem.id);
  if (!sumMoney(rows.map((r) => r.amount)).eq(previousAdvance))
    sourceRefuse(
      "Recorded advance deductions of " + i.employeeName + " do not match the payroll; review them before correcting."
    );
  ctx.advanceDeductionEvidence.push(
    await applyAdvanceDeductionCorrectionTx(ctx.tx, {
      companyId: ctx.companyId,
      runId: ctx.runId,
      runItemId: originalItem.id,
      employeeId: i.employeeId,
      payrollMonth: ctx.run.date.slice(0, 7),
      rows,
      after: advance,
      explicit,
      revision: ctx.revision,
      date: ctx.date,
      actor: ctx.actor,
      reason: ctx.reason,
    })
  );
}
async function correctPayrollItemTx(ctx: ItemCorrectionContext, i: Item, req: RequestedItem): Promise<Item> {
  const base = req.base,
    previous = payrollDeductionOf(i),
    worker = req.worker ?? previous;
  if (!worker.eq(previous)) await reviewWorkerDeductionChangeTx(ctx, i, previous, worker);
  const previousAdvance = toMoney(i.deduction),
    advance = req.advance ?? previousAdvance;
  if (!advance.eq(previousAdvance) || req.allocations)
    await correctAdvanceDeductionTx(ctx, i, previousAdvance, advance, req.allocations);
  const net = base.minus(advance).minus(worker);
  if (net.lt(0)) sourceRefuse("Corrected salary cannot be below the reviewed deductions.");
  return {
    ...i,
    baseSalary: base.toFixed(2),
    deduction: advance.toFixed(2),
    netPay: net.toFixed(2),
    payrollDeduction: worker.toFixed(2),
  };
}
function payrollItemsChanged(advanceDeductionEvidence: AdvanceDeductionEvidence[], old: Item[], next: Item[]) {
  return (
    advanceDeductionEvidence.some((e) => e.allocations.length > 0) ||
    next.some(
      (i, k) =>
        i.baseSalary !== old[k].baseSalary ||
        !toMoney(i.deduction).eq(old[k].deduction) ||
        !payrollDeductionOf(i).eq(payrollDeductionOf(old[k]))
    )
  );
}
async function postPayrollCorrectionVoucherTx(ctx: ItemCorrectionContext, lines: ErpVoucherLine[]) {
  const { tx, companyId, runId, date, actor, reason, revision } = ctx;
  // A reviewed redistribution with no net ledger effect (e.g. between advances
  // or between employees of the same expense group and funding account) is
  // still a dated revision with its own evidence, just without a voucher.
  const posted = lines.length
    ? await postErpVoucherTx(tx, {
        companyId,
        voucherType: "Journal",
        voucherDate: date,
        effectiveDate: date,
        currency: "USD",
        sourceModule: MANAGEMENT_SOURCE_MODULE,
        description: "Payroll correction #" + runId,
        lines,
        source: { type: "management-payroll-correction", id: companyId + ":" + runId, revision },
        actor: { ...actor, reason },
      })
    : null;
  if (posted?.replayed) sourceRefuse("Payroll correction already posted; refresh.");
  return posted;
}
async function recordPayrollCorrectionTx(
  ctx: ItemCorrectionContext,
  p: { next: Item[]; newAccount: number; oldTotal: Money; newTotal: Money; originalVoucherId: number },
  lines: ErpVoucherLine[]
) {
  const { tx, companyId, runId, date, actor, reason, revision } = ctx;
  const posted = await postPayrollCorrectionVoucherTx(ctx, lines);
  const payload: Payload = {
    items: p.next,
    paymentAccountId: p.newAccount,
    totalNet: p.newTotal.toFixed(2),
    totalBase: sumMoney(p.next.map((i) => i.baseSalary)).toFixed(2),
    delta: p.newTotal.minus(p.oldTotal).toFixed(2),
    settlement: posted ? "payment-account" : "net-zero",
    workerDeductionEvidence: ctx.workerDeductionEvidence,
    advanceDeductionEvidence: ctx.advanceDeductionEvidence,
  };
  await recordSourceRevision(tx, {
    companyId,
    kind: "payroll",
    id: runId,
    revision,
    originalVoucherId: p.originalVoucherId,
    voucherId: posted?.voucher.id ?? null,
    date,
    payload,
    actor,
    reason,
  });
  return { revision, changed: true, voucherId: posted?.voucher.id ?? null, date, ...payload };
}
type ClosedPayrollCorrectionInput = {
  companyId: number;
  runId: number;
  actor: SourceActor;
  reason: string;
  expectedRevision: number;
  items: CorrectionItemInput[];
  paymentAccountId?: number;
};
/** Correct net pay/base salary on an existing paid run. Historical advances are retained. Run-linked one-time deductions can be refunded
 * against exact original source rows; no monthly allocation is inferred. */
export async function correctClosedPayrollTx(tx: DbTransaction, p: ClosedPayrollCorrectionInput) {
  const { companyId, runId, actor, reason, expectedRevision } = p;
  const { through, date } = await beginSourceCorrection(tx, {
    companyId,
    kind: "payroll",
    id: runId,
    actor,
    reason,
    expectedRevision,
  });
  const run = await lockPaidClosedRunTx(tx, companyId, runId, through);
  const original = await lockOriginalRunItemsTx(tx, runId);
  const originalVoucher = await lockOriginalPaymentVoucherTx(tx, companyId, runId);
  const state = await payrollCorrectionState(tx, companyId, runId, original);
  checkSourceRevision(state.revisions, expectedRevision);
  const old = state.items;
  const { oldAccount, newAccount } = await resolveFundingAccountsTx(
    tx,
    companyId,
    state.paymentAccountId ?? run.paymentAccountId,
    p.paymentAccountId
  );
  const entries = await readBalancedOriginalEntriesTx(tx, companyId, originalVoucher, original, run);
  const requested = readRequestedItems(p.items, old);
  const ctx: ItemCorrectionContext = {
    tx,
    companyId,
    runId,
    run,
    original,
    date,
    actor,
    reason,
    revision: expectedRevision + 1,
    runRows: null,
    workerDeductionEvidence: [],
    advanceDeductionEvidence: [],
  };
  const next: Item[] = [];
  for (const i of old)
    next.push(
      await correctPayrollItemTx(
        ctx,
        i,
        defined(requested.get(i.employeeId), `corrected salary for employee ${i.employeeId}`)
      )
    );
  const groupIds = await verifyOriginalPayrollJournalTx(tx, companyId, original, entries, run);
  const { lines, oldTotal, newTotal } = buildPayrollCorrectionLines({
    runId,
    groupIds,
    old,
    next,
    oldAccount,
    newAccount,
  });
  const itemChanged = payrollItemsChanged(ctx.advanceDeductionEvidence, old, next);
  if (!lines.length && !itemChanged && newAccount === oldAccount)
    return { revision: expectedRevision, changed: false, totalNet: newTotal.toFixed(2) };
  return recordPayrollCorrectionTx(
    ctx,
    { next, newAccount, oldTotal, newTotal, originalVoucherId: originalVoucher.id },
    lines
  );
}
export async function readPayrollCorrectionEligibility(
  companyId: number,
  runId: number,
  date: string,
  status: string,
  items: Item[]
) {
  const through = await companyClosedThroughTx(db, companyId);
  const state = await payrollCorrectionState(db, companyId, runId, items);
  return {
    locked: !!through && date <= through,
    available: status === "PAID" && !!through && date <= through && !items.some((i) => i.nativeSalaryZmw != null),
    ...state,
  };
}
