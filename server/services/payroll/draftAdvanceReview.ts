import { createHash } from "node:crypto";
import { and, eq, inArray } from "drizzle-orm";
import { erpPayrollRunItems, erpPayrollRuns, salaryAdvances } from "@shared/schema";
import { nativePayrollAmounts } from "@shared/nativeEmployeeSalary";
import { db, type DbTransaction } from "../../db";
import { MoneyDecimal, moneyString, sumMoney, toMoney } from "../../lib/money";
import type { PayrollRunItem } from "./applyAdvanceDeductions";
import { PayrollServiceError } from "./payrollServiceError";
import { payrollDeductionOf } from "./payrollRunItems";

type Draft = typeof erpPayrollRuns.$inferSelect;

function capAdvance(item: PayrollRunItem, available: ReturnType<typeof toMoney>) {
  const saved = toMoney(item.deduction);
  if (saved.lte(available)) return item;
  const deduction = moneyString(available);
  if (item.nativeSalaryZmw != null) {
    if (!item.salaryExchangeRate) throw new PayrollServiceError(409, "Missing payroll exchange rate");
    const native = nativePayrollAmounts(
      item.nativeSalaryZmw,
      item.salaryExchangeRate,
      deduction,
      moneyString(payrollDeductionOf(item))
    );
    return { ...item, deduction, netPay: native.netPay, nativeNetPayZmw: native.nativeNetPayZmw };
  }
  const net = MoneyDecimal.max(0, toMoney(item.baseSalary).minus(payrollDeductionOf(item)).minus(available));
  return { ...item, deduction, netPay: moneyString(net) };
}

// Consume the available balance only once even if an employee appears in multiple groups.
export async function reviewAdvances(run: Draft, original: PayrollRunItem[]) {
  const ids = original.map((row) => row.employeeId);
  const advances = await db
    .select()
    .from(salaryAdvances)
    .where(
      and(
        eq(salaryAdvances.companyId, run.companyId),
        eq(salaryAdvances.fullyPaid, false),
        inArray(salaryAdvances.employeeId, ids)
      )
    );
  const balances = new Map<number, ReturnType<typeof toMoney>>();
  for (const advance of advances) {
    const amount = toMoney(advance.remainingBalance);
    if (amount.gt(0)) balances.set(advance.employeeId, toMoney(balances.get(advance.employeeId)).plus(amount));
  }
  const items = [...original]
    .sort((a, b) => a.id - b.id)
    .map((row) => {
      const available = balances.get(row.employeeId) ?? toMoney(0);
      const item = capAdvance(row, available);
      balances.set(row.employeeId, available.minus(MoneyDecimal.max(0, item.deduction)));
      return item;
    });
  const advanceReview = createHash("sha256")
    .update(JSON.stringify([run.companyId, run.id, run.date, run.notes, items]))
    .digest("hex");
  return {
    ...run,
    items,
    advanceReview,
    itemCount: items.length,
    totalNet: moneyString(sumMoney(items.map((item) => item.netPay))),
  };
}

export async function previewDraftAdvances(companyId: number, runId: number) {
  const [run] = await db
    .select()
    .from(erpPayrollRuns)
    .where(and(eq(erpPayrollRuns.id, runId), eq(erpPayrollRuns.companyId, companyId)));
  if (!run) throw new PayrollServiceError(404, "Payroll run not found");
  if (run.status !== "DRAFT") throw new PayrollServiceError(409, "Only drafts can be refreshed");
  const rows = await db.select().from(erpPayrollRunItems).where(eq(erpPayrollRunItems.runId, runId));
  return reviewAdvances(run, rows);
}

export async function reviewedPaymentItems(run: Draft, original: PayrollRunItem[], token?: string) {
  if (!token) return original;
  const review = await reviewAdvances(run, original);
  if (review.advanceReview !== token)
    throw new PayrollServiceError(409, "Payroll changed. Refresh advances again before paying.");
  return review.items;
}

// Called only after the original draft has been locked and compared. The normal
// payment path still locks and settles real advances or rolls everything back.
export async function saveReviewedItems(tx: DbTransaction, locked: PayrollRunItem[], reviewed: PayrollRunItem[]) {
  const byId = new Map(reviewed.map((row) => [row.id, row]));
  const result = [];
  for (const row of locked) {
    const item = byId.get(row.id);
    if (!item) throw new PayrollServiceError(409, "Payroll items changed");
    if (item.deduction !== row.deduction) {
      const { deduction, netPay, nativeNetPayZmw } = item;
      await tx
        .update(erpPayrollRunItems)
        .set({ deduction, netPay, nativeNetPayZmw })
        .where(and(eq(erpPayrollRunItems.id, row.id), eq(erpPayrollRunItems.runId, row.runId)));
    }
    result.push(item);
  }
  return result;
}
