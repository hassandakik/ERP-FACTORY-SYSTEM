import { and, eq, sql, isNull } from "drizzle-orm";
import {
  erpPayrollRuns,
  erpPayrollRunItems,
  factoryWorkerDeductions,
  vouchers,
  voucherEntries,
  ledgerAccounts,
} from "@shared/schema";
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
type Item = typeof erpPayrollRunItems.$inferSelect;
type Payload = {
  items: Item[];
  paymentAccountId: number;
  totalNet: string;
  totalBase: string;
  delta: string;
  settlement?: "payment-account" | "net-zero";
  workerDeductionEvidence?: { employeeId: number; sourceIds: number[]; before: string; after: string }[];
  advanceDeductionEvidence?: AdvanceDeductionEvidence[];
};
const groupCode = (name: string | null) =>
  name?.trim()
    ? "SAL_EXP_" +
      name
        .trim()
        .toUpperCase()
        .replace(/[^A-Z0-9]/g, "_")
        .substring(0, 25)
    : "SALARY_EXPENSE";
const exact = (value: unknown) => {
  if ((typeof value !== "string" && typeof value !== "number") || !/^\d+(\.\d+)?$/.test(String(value)))
    sourceRefuse("Enter an exact salary amount.");
  const n = parseMoneyInput(value);
  if (!n || n.lt(0) || !n.eq(n.toDecimalPlaces(2))) sourceRefuse("Salary must be non-negative USD cents.");
  return n;
};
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
/** Correct net pay/base salary on an existing paid run. Historical advances are retained. Run-linked one-time deductions can be refunded
 * against exact original source rows; no monthly allocation is inferred. */
export async function correctClosedPayrollTx(
  tx: DbTransaction,
  p: {
    companyId: number;
    runId: number;
    actor: SourceActor;
    reason: string;
    expectedRevision: number;
    items: {
      employeeId: number;
      baseSalary: unknown;
      payrollDeduction?: unknown;
      advanceDeduction?: unknown;
      advanceAllocations?: AdvanceAllocationInput[];
    }[];
    paymentAccountId?: number;
  }
) {
  const { companyId, runId, actor, reason, expectedRevision } = p;
  const { through, date } = await beginSourceCorrection(tx, {
    companyId,
    kind: "payroll",
    id: runId,
    actor,
    reason,
    expectedRevision,
  });
  const [run] = await tx
    .select()
    .from(erpPayrollRuns)
    .where(and(eq(erpPayrollRuns.id, runId), eq(erpPayrollRuns.companyId, companyId)))
    .for("update");
  if (!run || run.status !== "PAID" || run.date > through)
    sourceRefuse("Choose a paid payroll run in the closed period.");
  const original = await tx
    .select()
    .from(erpPayrollRunItems)
    .where(eq(erpPayrollRunItems.runId, runId))
    .orderBy(erpPayrollRunItems.id)
    .for("update");
  if (
    !original.length ||
    original.some((i) => i.nativeSalaryZmw != null) ||
    new Set(original.map((i) => i.employeeId)).size !== original.length
  )
    sourceRefuse("Original USD payroll item evidence is incomplete.");
  const originalVouchers = await tx
    .select()
    .from(vouchers)
    .where(
      and(
        eq(vouchers.companyId, companyId),
        isNull(vouchers.deletedAt),
        eq(vouchers.optional, false),
        sql`${vouchers.voucherNumber} LIKE ${"SAL-" + runId + "-%"}`
      )
    )
    .for("update");
  if (
    originalVouchers.length !== 1 ||
    originalVouchers[0].currency !== "USD" ||
    originalVouchers[0].voucherType !== "Payment" ||
    originalVouchers[0].reversalOfVoucherId != null
  )
    sourceRefuse("Exactly one original posted USD payroll payment is required.");
  const originalVoucher = originalVouchers[0];
  const reversed = await tx.execute(
    sql`SELECT 1 FROM vouchers WHERE company_id=${companyId} AND reversal_of_voucher_id=${originalVoucher.id} AND deleted_at IS NULL LIMIT 1`
  );
  if (reversed.rows.length) sourceRefuse("Original payroll payment was reversed.");
  const state = await payrollCorrectionState(tx, companyId, runId, original);
  checkSourceRevision(state.revisions, expectedRevision);
  const old = state.items;
  const oldAccount = state.paymentAccountId ?? run.paymentAccountId;
  const newAccount = p.paymentAccountId ?? oldAccount;
  if (!oldAccount || !newAccount) sourceRefuse("Missing funding account.");
  const [funding] = await tx
    .select()
    .from(ledgerAccounts)
    .where(
      and(eq(ledgerAccounts.companyId, companyId), eq(ledgerAccounts.id, newAccount), isNull(ledgerAccounts.deletedAt))
    );
  if (!funding || !["Cash", "Bank"].includes(funding.accountType))
    sourceRefuse("Select an owned cash or bank ledger account.");
  const entries = await tx
    .select()
    .from(voucherEntries)
    .where(and(eq(voucherEntries.companyId, companyId), eq(voucherEntries.voucherId, originalVoucher.id)));
  const originalTotal = sumMoney(original.map((i) => i.netPay));
  if (
    !toMoney(originalVoucher.totalAmount).eq(originalTotal) ||
    !sumMoney(
      entries
        .filter((e) => e.ledgerAccountId === run.paymentAccountId)
        .map((e) => toMoney(e.creditAmount).minus(e.debitAmount ?? 0))
    ).eq(originalTotal)
  )
    sourceRefuse("Original payment and payroll rows do not balance.");
  const requested = new Map(
    p.items.map((i) => [
      i.employeeId,
      {
        base: exact(i.baseSalary),
        worker: i.payrollDeduction === undefined ? undefined : exact(i.payrollDeduction),
        advance: i.advanceDeduction === undefined ? undefined : exact(i.advanceDeduction),
        allocations: i.advanceAllocations,
      },
    ])
  );
  if (
    requested.size !== p.items.length ||
    requested.size !== old.length ||
    old.some((i) => !requested.has(i.employeeId))
  )
    sourceRefuse("Keep the original employee list; enter corrected salary for every worker.");
  const workerDeductionEvidence: NonNullable<Payload["workerDeductionEvidence"]> = [];
  const advanceDeductionEvidence: AdvanceDeductionEvidence[] = [];
  const revision = expectedRevision + 1;
  let runRows: Map<number, RunAdvanceDeduction[]> | null = null;
  const next: Item[] = [];
  for (const i of old) {
    const req = requested.get(i.employeeId)!;
    const base = req.base,
      previous = payrollDeductionOf(i),
      worker = req.worker ?? previous;
    if (!worker.eq(previous)) {
      const originalItem = original.find((o) => o.employeeId === i.employeeId)!;
      const rows = await tx
        .select()
        .from(factoryWorkerDeductions)
        .where(
          and(
            eq(factoryWorkerDeductions.companyId, companyId),
            eq(factoryWorkerDeductions.workerId, i.employeeId),
            eq(factoryWorkerDeductions.erpPayrollRunId, runId),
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
      workerDeductionEvidence.push({ employeeId: i.employeeId, ...evidence });
    }
    const previousAdvance = toMoney(i.deduction),
      advance = req.advance ?? previousAdvance;
    if (!advance.eq(previousAdvance) || req.allocations) {
      // Exact run/item-linked deduction rows only; legacy month-only rows must
      // be attributed in the deduction review first.
      runRows ??= await runAdvanceDeductionsTx(tx, companyId, runId, { lock: true });
      const originalItem = original.find((o) => o.employeeId === i.employeeId)!;
      const rows = (runRows.get(i.employeeId) ?? []).filter((r) => r.runItemId === originalItem.id);
      if (!sumMoney(rows.map((r) => r.amount)).eq(previousAdvance))
        sourceRefuse(
          "Recorded advance deductions of " +
            i.employeeName +
            " do not match the payroll; review them before correcting."
        );
      advanceDeductionEvidence.push(
        await applyAdvanceDeductionCorrectionTx(tx, {
          companyId,
          runId,
          runItemId: originalItem.id,
          employeeId: i.employeeId,
          payrollMonth: run.date.slice(0, 7),
          rows,
          after: advance,
          explicit: req.allocations,
          revision,
          date,
          actor,
          reason,
        })
      );
    }
    const net = base.minus(advance).minus(worker);
    if (net.lt(0)) sourceRefuse("Corrected salary cannot be below the reviewed deductions.");
    next.push({
      ...i,
      baseSalary: base.toFixed(2),
      deduction: advance.toFixed(2),
      netPay: net.toFixed(2),
      payrollDeduction: worker.toFixed(2),
    });
  }
  const accountRows = await tx.select().from(ledgerAccounts).where(eq(ledgerAccounts.companyId, companyId));
  const groupIds = new Map<string, number>();
  for (const i of original) {
    const code = groupCode(i.groupName);
    const candidates = accountRows.filter((a) => a.code === code && a.accountType === "Expense" && !a.deletedAt);
    if (candidates.length !== 1) sourceRefuse("Original payroll expense group account is unavailable.");
    groupIds.set(code, candidates[0].id);
  }
  const byAccount = new Map<number, ReturnType<typeof toMoney>>();
  const add = (id: number, amount: ReturnType<typeof toMoney>) =>
    byAccount.set(id, (byAccount.get(id) ?? toMoney(0)).plus(amount));
  for (const i of original) add(groupIds.get(groupCode(i.groupName))!, toMoney(i.netPay));
  for (const [id, amount] of byAccount) {
    if (
      !sumMoney(
        entries.filter((e) => e.ledgerAccountId === id).map((e) => toMoney(e.debitAmount).minus(e.creditAmount ?? 0))
      ).eq(amount)
    )
      sourceRefuse("Original salary expense group does not match the payroll rows.");
  }
  if (
    entries.some(
      (e) =>
        !e.ledgerAccountId ||
        e.employeeId ||
        e.customerId ||
        e.supplierId ||
        e.factorySupplierId ||
        e.bankAccountId ||
        e.fixedAssetId ||
        (e.transactionCurrency ?? "USD") !== "USD" ||
        (!byAccount.has(e.ledgerAccountId) && e.ledgerAccountId !== run.paymentAccountId)
    )
  )
    sourceRefuse("Original payroll journal contains unsupported linked lines.");
  byAccount.clear();
  for (let i = 0; i < old.length; i++)
    add(groupIds.get(groupCode(old[i].groupName))!, toMoney(next[i].netPay).minus(old[i].netPay));
  const oldTotal = sumMoney(old.map((i) => i.netPay)),
    newTotal = sumMoney(next.map((i) => i.netPay));
  add(oldAccount, oldTotal);
  add(newAccount, newTotal.negated());
  const lines: ErpVoucherLine[] = [...byAccount]
    .filter(([, n]) => !n.isZero())
    .map(([id, n]) => ({
      ledgerAccountId: id,
      debit: n.gt(0) ? n.toFixed(2) : "0",
      credit: n.lt(0) ? n.abs().toFixed(2) : "0",
      narration: "Correction to payroll run #" + runId,
    }));
  const itemChanged =
    advanceDeductionEvidence.some((e) => e.allocations.length > 0) ||
    next.some(
      (i, k) =>
        i.baseSalary !== old[k].baseSalary ||
        !toMoney(i.deduction).eq(old[k].deduction) ||
        !payrollDeductionOf(i).eq(payrollDeductionOf(old[k]))
    );
  if (!lines.length && !itemChanged && newAccount === oldAccount)
    return { revision: expectedRevision, changed: false, totalNet: newTotal.toFixed(2) };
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
  const payload: Payload = {
    items: next,
    paymentAccountId: newAccount,
    totalNet: newTotal.toFixed(2),
    totalBase: sumMoney(next.map((i) => i.baseSalary)).toFixed(2),
    delta: newTotal.minus(oldTotal).toFixed(2),
    settlement: posted ? "payment-account" : "net-zero",
    workerDeductionEvidence,
    advanceDeductionEvidence,
  };
  await recordSourceRevision(tx, {
    companyId,
    kind: "payroll",
    id: runId,
    revision,
    originalVoucherId: originalVoucher.id,
    voucherId: posted?.voucher.id ?? null,
    date,
    payload,
    actor,
    reason,
  });
  return { revision, changed: true, voucherId: posted?.voucher.id ?? null, date, ...payload };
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
