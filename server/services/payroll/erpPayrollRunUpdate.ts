/**
 * ERP payroll run updates (PATCH /api/payroll/runs/:id).
 *
 * The route parses the request and answers; these functions take typed inputs,
 * do the reads, rules and writes, and throw `PayrollServiceError` (an HttpError with
 * the status the route answers) or `ZambiaVoucherRateError` (answered 409).
 */
import type Decimal from "decimal.js";
import { and, eq, inArray, isNotNull, like, or } from "drizzle-orm";
import {
  erpPayrollRunItems,
  erpPayrollRuns,
  factoryWorkerDeductions,
  salaryAdvanceDeductions,
  salaryAdvances,
  vouchers,
} from "@shared/schema";
import { db, type DbTransaction } from "../../db";
import { MoneyDecimal, moneyString, sumMoney, toMoney } from "../../lib/money";
import { storage } from "../../storage";
import { getExchangeRateForDate } from "../../storage/accounting/exchange-rates";
import { allLedgerAccountsOwned } from "../../routes/helpers/companyOwnership";
import { postErpVoucherTx, type ErpVoucherLine } from "../accounting/erp-voucher-posting/erpVoucherPosting";
import type { PostingActor } from "../accounting/centralPostingEngineHelpers";
import { ZambiaVoucherRateError } from "../accounting/zambia/zambiaVoucherRatePolicy";
import { snapshotNativePayrollRows } from "./nativePayrollRun";
import { recordDeductionSourceTx } from "./advanceDeductionSources";
import { PayrollServiceError } from "./payrollServiceError";
import { payrollPaymentLines, payrollPaymentMeta, payrollPaymentRate } from "./payrollPaymentCurrency";
import { payrollDeductionOf, payrollItemRows, type PayrollItemInput } from "./payrollRunItems";
import { defined } from "@shared/defined";

type PayrollRun = typeof erpPayrollRuns.$inferSelect;
type PayrollRunItem = typeof erpPayrollRunItems.$inferSelect;
type Voucher = Awaited<ReturnType<typeof postErpVoucherTx>>["voucher"];

/** The company's run, or a 404 refusal. */
export async function loadErpPayrollRun(companyId: number, runId: number): Promise<PayrollRun> {
  const [run] = await db
    .select()
    .from(erpPayrollRuns)
    .where(and(eq(erpPayrollRuns.id, runId), eq(erpPayrollRuns.companyId, companyId)));
  if (!run) throw new PayrollServiceError(404, "Payroll run not found");
  return run;
}

export interface PayErpPayrollRunInput {
  companyId: number;
  runId: number;
  paymentAccountId: string | number | null | undefined;
  currency?: "USD" | "ZMW";
  exchangeRate?: string | number | null;
  actor: PostingActor;
}

export interface PayErpPayrollRunResult {
  updated: PayrollRun;
  voucher: Voucher;
  paymentAccountId: number;
  payDate: string;
}

/**
 * The exact pending worker-deduction records each run item represents, checked
 * before any posting so stale/deleted deductions cannot make the paid payroll
 * disagree with the saved preview.
 */
async function pendingDeductionIdsByEmployee(tx: DbTransaction, companyId: number, runItems: PayrollRunItem[]) {
  const idsByEmployee = new Map<number, number[]>();
  for (const item of runItems) {
    const target = payrollDeductionOf(item);
    if (target.lte(0) || !item.employeeId) continue;

    const pending = await tx
      .select()
      .from(factoryWorkerDeductions)
      .where(
        and(
          eq(factoryWorkerDeductions.companyId, companyId),
          eq(factoryWorkerDeductions.workerId, item.employeeId),
          eq(factoryWorkerDeductions.applied, false)
        )
      )
      .orderBy(factoryWorkerDeductions.createdAt, factoryWorkerDeductions.id)
      .for("update");

    let accumulated: Decimal = new MoneyDecimal(0);
    const ids: number[] = [];
    for (const ded of pending) {
      if (accumulated.gte(target.minus("0.005"))) break;
      accumulated = accumulated.plus(toMoney(ded.amount));
      ids.push(ded.id);
    }
    if (accumulated.minus(target).abs().gt("0.005")) {
      throw new PayrollServiceError(
        409,
        `Pending payroll deductions changed for ${item.employeeName}. Refresh the payroll preview and try again.`
      );
    }
    idsByEmployee.set(item.employeeId, ids);
  }
  return idsByEmployee;
}

/** Net pay per worker group in the payment currency (native rows keep their saved ZMW net). */
async function paymentTotalsByGroup(
  companyId: number,
  run: PayrollRun,
  runItems: PayrollRunItem[],
  currency: string | undefined,
  exchangeRate: string | number | null | undefined
) {
  const fxRate = await payrollPaymentRate(companyId, run.date, currency, exchangeRate);
  const hasNativeSalary = runItems.some((item) => item.nativeSalaryZmw != null);
  const nativeInput = !!fxRate && hasNativeSalary;
  const approvedSalaryRate =
    fxRate ?? (hasNativeSalary ? (await getExchangeRateForDate(companyId, "USD", "ZMW", run.date))?.rate : null);
  if (
    hasNativeSalary &&
    (!approvedSalaryRate ||
      runItems.some(
        (item) =>
          item.nativeSalaryZmw != null &&
          (item.nativeNetPayZmw == null ||
            item.salaryExchangeRate == null ||
            !new MoneyDecimal(item.salaryExchangeRate).eq(approvedSalaryRate))
      ))
  ) {
    throw new ZambiaVoucherRateError(
      "Payroll draft's native salary rate differs from the approved rate. Regenerate the draft before payment."
    );
  }
  const itemsByGroup = new Map<string, Decimal>();
  for (const item of runItems) {
    const grp = (item.groupName || "").trim() || "__default__";
    const amount = nativeInput
      ? item.nativeNetPayZmw != null
        ? toMoney(item.nativeNetPayZmw)
        : toMoney(item.netPay).times(defined(fxRate, "payroll payment FX rate")).toDecimalPlaces(2)
      : toMoney(item.netPay);
    itemsByGroup.set(grp, (itemsByGroup.get(grp) ?? new MoneyDecimal(0)).plus(amount));
  }
  return { fxRate, nativeInput, itemsByGroup };
}

/** One salary-expense debit per worker group, creating missing group expense accounts. */
async function groupExpenseDebits(companyId: number, runId: number, itemsByGroup: Map<string, Decimal>) {
  const allAccounts = await storage.getAllLedgerAccounts(companyId);
  const debits: ErpVoucherLine[] = [];
  for (const [grp, grpTotal] of itemsByGroup) {
    const isDefault = grp === "__default__";
    const expCode = isDefault
      ? "SALARY_EXPENSE"
      : `SAL_EXP_${grp
          .toUpperCase()
          .replace(/[^A-Z0-9]/g, "_")
          .substring(0, 25)}`;
    const expName = isDefault ? "Salary Expense" : `Salary Expense - ${grp}`;

    let expAccount = allAccounts.find((a) => a.code === expCode);
    if (!expAccount) {
      expAccount = await storage.createLedgerAccount({
        companyId,
        code: expCode,
        name: expName,
        accountType: "Expense",
        openingBalance: "0",
        active: true,
      });
    }
    debits.push({
      ledgerAccountId: expAccount.id,
      debit: grpTotal,
      narration: isDefault ? `Salary expense — payroll run #${runId}` : `Salary expense - ${grp} — run #${runId}`,
    });
  }
  return debits;
}

/** Deduct each item's advance deduction from the employee's outstanding advances, oldest first. */
async function applyAdvanceDeductions(
  tx: DbTransaction,
  p: { companyId: number; runId: number; payDate: string; runItems: PayrollRunItem[]; linkedBy: string }
) {
  const { companyId, runId, payDate, runItems, linkedBy } = p;
  const payMonth = payDate.substring(0, 7);
  for (const item of runItems) {
    const deductAmt = toMoney(item.deduction);
    if (deductAmt.lte(0) || !item.employeeId) continue;

    const outstanding = await tx
      .select()
      .from(salaryAdvances)
      .where(
        and(
          eq(salaryAdvances.employeeId, item.employeeId),
          eq(salaryAdvances.companyId, companyId),
          eq(salaryAdvances.fullyPaid, false)
        )
      )
      .orderBy(salaryAdvances.advanceDate, salaryAdvances.id)
      .for("update");

    let remaining = deductAmt;
    for (const adv of outstanding) {
      if (remaining.lte("0.001")) break;
      const bal = toMoney(adv.remainingBalance);
      if (bal.lte(0)) continue;
      const toDeduct = MoneyDecimal.min(remaining, bal);
      const newBal = MoneyDecimal.max(0, bal.minus(toDeduct));
      const fullyPaid = newBal.eq(0);

      const [recorded] = await tx
        .insert(salaryAdvanceDeductions)
        .values({
          salaryAdvanceId: adv.id,
          payrollMonth: payMonth,
          deductionAmount: moneyString(toDeduct),
          // Dated with the run's payment voucher, so dated Net Position consumes
          // the advance on the same day the net salary is expensed.
          createdAt: new Date(`${payDate}T12:00:00Z`),
        })
        .returning({ id: salaryAdvanceDeductions.id });
      // Permanent run/item linkage: undo and corrections never select by month.
      await recordDeductionSourceTx(tx, {
        companyId,
        employeeId: item.employeeId,
        deductionId: recorded.id,
        kind: "payroll",
        runId,
        runItemId: item.id,
        evidence: `payroll run #${runId} payment`,
        linkedBy,
      });
      await tx
        .update(salaryAdvances)
        .set({ remainingBalance: moneyString(newBal), fullyPaid })
        .where(eq(salaryAdvances.id, adv.id));
      remaining = remaining.minus(toDeduct);
    }
    if (!remaining.isZero())
      throw new PayrollServiceError(
        409,
        `Outstanding salary advances changed for ${item.employeeName}. Refresh the payroll preview before paying.`
      );
  }
}

/** Mark one-time worker deductions as applied by this run. */
async function markWorkerDeductionsApplied(
  tx: DbTransaction,
  companyId: number,
  runId: number,
  idsByEmployee: Map<number, number[]>
) {
  for (const [employeeId, deductionIds] of idsByEmployee) {
    if (deductionIds.length === 0) continue;
    const applied = await tx
      .update(factoryWorkerDeductions)
      .set({ applied: true, erpPayrollRunId: runId })
      .where(
        and(
          eq(factoryWorkerDeductions.companyId, companyId),
          eq(factoryWorkerDeductions.workerId, employeeId),
          eq(factoryWorkerDeductions.applied, false),
          inArray(factoryWorkerDeductions.id, deductionIds)
        )
      )
      .returning({ id: factoryWorkerDeductions.id });
    if (applied.length !== deductionIds.length)
      throw new PayrollServiceError(409, "Pending worker deductions changed before posting.");
  }
}

/** Lock the draft run and its items; refuse when either changed since the
 * caller loaded them. Returns the items in deterministic employee order. */
async function lockUnchangedDraftRunTx(
  tx: DbTransaction,
  companyId: number,
  run: { id: number; date: string; notes: string | null },
  runItems: PayrollRunItem[]
) {
  const runId = run.id;
  const [lockedRun] = await tx
    .select()
    .from(erpPayrollRuns)
    .where(and(eq(erpPayrollRuns.id, runId), eq(erpPayrollRuns.companyId, companyId)))
    .for("update");
  if (!lockedRun || lockedRun.status !== "DRAFT" || lockedRun.date !== run.date || lockedRun.notes !== run.notes)
    throw new PayrollServiceError(409, "Payroll run changed; refresh before paying.");
  const lockedItems = await tx
    .select()
    .from(erpPayrollRunItems)
    .where(eq(erpPayrollRunItems.runId, runId))
    .orderBy(erpPayrollRunItems.id)
    .for("update");
  if (JSON.stringify(lockedItems) !== JSON.stringify([...runItems].sort((a, b) => a.id - b.id)))
    throw new PayrollServiceError(409, "Payroll items changed; refresh before paying.");
  return [...lockedItems].sort((a, b) => a.employeeId - b.employeeId || a.id - b.id);
}

/** The run's payment keeps its SAL-{run}- family number: the run undo
 * (runs-lifecycle.ts), the voucher bulk delete and the central payment
 * deletion policy find it by that prefix to reverse the run. The suffix is
 * the payment's generation (1 + the run's earlier, deleted payment
 * vouchers), so a re-pay after an undo posts a new voucher instead of
 * replaying the deleted one; a repeated request of one generation replays. */
async function nextPaymentGenerationTx(tx: DbTransaction, companyId: number, runId: number) {
  const earlierPayments = await tx
    .select({ id: vouchers.id })
    .from(vouchers)
    .where(
      and(
        eq(vouchers.companyId, companyId),
        isNotNull(vouchers.deletedAt),
        or(like(vouchers.voucherNumber, `SAL-${runId}-%`), like(vouchers.originalVoucherNumber, `SAL-${runId}-%`))
      )
    );
  return earlierPayments.length + 1;
}

/** Mark a run PAID: post its payment voucher, then apply advance and worker deductions. */
export async function payErpPayrollRun(input: PayErpPayrollRunInput): Promise<PayErpPayrollRunResult> {
  const { companyId, runId, paymentAccountId } = input;
  const run = await loadErpPayrollRun(companyId, runId);
  if (run.status === "PAID") throw new PayrollServiceError(400, "Already paid");
  if (!paymentAccountId) throw new PayrollServiceError(400, "Payment account required");
  // The account is a body id the path-based company scope never sees.
  if (!(await allLedgerAccountsOwned(companyId, [paymentAccountId]))) {
    throw new PayrollServiceError(404, "Payment account not found");
  }

  const runItems = await db.select().from(erpPayrollRunItems).where(eq(erpPayrollRunItems.runId, runId));
  const totalAmount = sumMoney(runItems.map((i) => i.netPay));
  if (totalAmount.lte(0)) throw new PayrollServiceError(400, "Total net pay must be > 0");

  const payDate = run.date;
  const { fxRate, nativeInput, itemsByGroup } = await paymentTotalsByGroup(
    companyId,
    run,
    runItems,
    input.currency,
    input.exchangeRate
  );
  const paymentTotal = sumMoney([...itemsByGroup.values()]);
  const runGroupDebits = await groupExpenseDebits(companyId, runId, itemsByGroup);
  const paymentAccount = parseInt(String(paymentAccountId));

  // Voucher header and every entry commit together (balanced-voucher trigger),
  // through the central engine (one payment per run; a repeated pay request
  // returns it), the run marked PAID in the same transaction.
  const { voucher, updated } = await db.transaction(async (tx) => {
    const orderedItems = await lockUnchangedDraftRunTx(tx, companyId, run, runItems);
    const deductionIdsByEmployee = await pendingDeductionIdsByEmployee(tx, companyId, orderedItems);
    const generation = await nextPaymentGenerationTx(tx, companyId, runId);
    const { voucher } = await postErpVoucherTx(tx, {
      companyId,
      voucherType: "Payment",
      voucherNumber: `SAL-${runId}-${generation}`,
      voucherDate: payDate,
      description: run.notes || `Payroll run #${runId} — ${runItems.length} workers`,
      ...payrollPaymentMeta(fxRate),
      lines: payrollPaymentLines(
        [
          ...runGroupDebits,
          { ledgerAccountId: paymentAccount, credit: paymentTotal, narration: `Cash paid — payroll run #${runId}` },
        ],
        fxRate,
        nativeInput ? "native" : "usd"
      ),
      source: { type: "erp-payroll-run", id: runId, revision: generation > 1 ? `g${generation}` : null },
      actor: input.actor,
    });
    const [updated] = await tx
      .update(erpPayrollRuns)
      .set({ status: "PAID", paymentAccountId: paymentAccount, paidAt: new Date().toISOString() })
      .where(eq(erpPayrollRuns.id, runId))
      .returning();
    await applyAdvanceDeductions(tx, {
      companyId,
      runId,
      payDate,
      runItems: orderedItems,
      linkedBy: String(input.actor.userId ?? "payroll"),
    });
    await markWorkerDeductionsApplied(tx, companyId, runId, deductionIdsByEmployee);
    return { voucher, updated };
  });
  return { updated, voucher, paymentAccountId: paymentAccount, payDate };
}

export interface UpdateErpPayrollRunDraftInput {
  companyId: number;
  runId: number;
  items?: PayrollItemInput[] | null;
  date?: string | null;
  notes?: string | null;
}

async function runHasNativeItems(runId: number) {
  const rows = await db
    .select({ nativeSalaryZmw: erpPayrollRunItems.nativeSalaryZmw })
    .from(erpPayrollRunItems)
    .where(eq(erpPayrollRunItems.runId, runId));
  return rows.some((item) => item.nativeSalaryZmw != null);
}

/** Update a DRAFT run's notes, date and items; returns the run with its items. */
export async function updateErpPayrollRunDraft(input: UpdateErpPayrollRunDraftInput) {
  const { companyId, runId, items, date, notes } = input;
  const run = await loadErpPayrollRun(companyId, runId);
  if (run.status === "PAID") throw new PayrollServiceError(400, "Cannot edit a paid run");
  const updates: Partial<typeof erpPayrollRuns.$inferInsert> = {};
  if (notes !== undefined) updates.notes = notes;
  if (date) updates.date = date;
  const checked = Array.isArray(items) && items.length > 0 ? payrollItemRows(items, runId) : null;
  if (checked && "invalidEmployee" in checked) {
    throw new PayrollServiceError(400, "Invalid payroll salary amounts", { employee: checked.invalidEmployee });
  }
  const dateChanged = !!date && date !== run.date;
  if (!checked && dateChanged && (await runHasNativeItems(runId))) {
    throw new ZambiaVoucherRateError("Regenerate native salary items when changing the payroll date.");
  }
  const refreshed = checked ? await snapshotNativePayrollRows(companyId, date || run.date, checked.rows) : null;
  await db.transaction(async (tx) => {
    if (Object.keys(updates).length) await tx.update(erpPayrollRuns).set(updates).where(eq(erpPayrollRuns.id, runId));
    if (refreshed) {
      await tx.delete(erpPayrollRunItems).where(eq(erpPayrollRunItems.runId, runId));
      await tx.insert(erpPayrollRunItems).values(refreshed);
    }
  });
  const [updated] = await db.select().from(erpPayrollRuns).where(eq(erpPayrollRuns.id, runId));
  const updatedItems = await db.select().from(erpPayrollRunItems).where(eq(erpPayrollRunItems.runId, runId));
  return { ...updated, items: updatedItems };
}
