// Extracted from ./bulk-delete.ts
import type { DbTransaction } from "../../db";
import { MoneyDecimal, moneyString, toMoney } from "../../lib/money";
import { salaryAdvances, salaryAdvanceDeductions, erpPayrollRuns, erpPayrollRunItems } from "@shared/schema";
import { eq, and, inArray } from "drizzle-orm";

/**
 * Restores one employee's salary-advance deductions taken in this payroll
 * month: the remaining balance gets the deduction back (capped at the advance
 * amount) and the deduction row is removed.
 */
async function restoreEmployeeAdvanceDeductionsTx(
  tx: DbTransaction,
  companyId: number,
  employeeId: number,
  payMonth: string
) {
  const empAdvances = await tx
    .select({ id: salaryAdvances.id })
    .from(salaryAdvances)
    .where(and(eq(salaryAdvances.employeeId, employeeId), eq(salaryAdvances.companyId, companyId)));
  const advIds = empAdvances.map((a) => a.id);
  if (advIds.length === 0) return;
  const deductions = await tx
    .select()
    .from(salaryAdvanceDeductions)
    .where(
      and(inArray(salaryAdvanceDeductions.salaryAdvanceId, advIds), eq(salaryAdvanceDeductions.payrollMonth, payMonth))
    );
  for (const ded of deductions) {
    const dedAmt = toMoney(ded.deductionAmount);
    const [adv] = await tx.select().from(salaryAdvances).where(eq(salaryAdvances.id, ded.salaryAdvanceId));
    if (!adv) continue;
    const newBal = MoneyDecimal.min(toMoney(adv.remainingBalance).plus(dedAmt), toMoney(adv.amount));
    await tx
      .update(salaryAdvances)
      .set({ remainingBalance: moneyString(newBal), fullyPaid: false })
      .where(eq(salaryAdvances.id, adv.id));
    await tx.delete(salaryAdvanceDeductions).where(eq(salaryAdvanceDeductions.id, ded.id));
  }
}

/** If this is a SAL- payroll voucher, also reverse the payroll run (in the caller's transaction). */
export async function reversePaidPayrollRunForVoucherTx(
  tx: DbTransaction,
  companyId: number,
  voucherNumber: string | null
) {
  if (!voucherNumber || !/^SAL-\d+-/.test(voucherNumber)) return;
  const runIdMatch = voucherNumber.match(/^SAL-(\d+)-/);
  if (!runIdMatch) return;
  const payRunId = parseInt(runIdMatch[1]);
  const [payRun] = await tx
    .select()
    .from(erpPayrollRuns)
    .where(
      and(eq(erpPayrollRuns.id, payRunId), eq(erpPayrollRuns.companyId, companyId), eq(erpPayrollRuns.status, "PAID"))
    );
  if (!payRun) return;
  const runItems = await tx.select().from(erpPayrollRunItems).where(eq(erpPayrollRunItems.runId, payRunId));
  const payMonth = payRun.date.substring(0, 7);
  for (const item of runItems) {
    if (toMoney(item.deduction).lessThanOrEqualTo(0) || !item.employeeId) continue;
    await restoreEmployeeAdvanceDeductionsTx(tx, companyId, item.employeeId, payMonth);
  }
  await tx
    .update(erpPayrollRuns)
    .set({ status: "DRAFT", paymentAccountId: null, paidAt: null })
    .where(eq(erpPayrollRuns.id, payRunId));
}
