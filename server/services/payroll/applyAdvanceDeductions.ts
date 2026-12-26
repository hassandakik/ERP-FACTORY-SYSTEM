// Extracted from ./erpPayrollRunUpdate.ts
import type Decimal from "decimal.js";
import { and, eq, inArray } from "drizzle-orm";
import { erpPayrollRunItems, factoryWorkerDeductions, salaryAdvanceDeductions, salaryAdvances } from "@shared/schema";
import { type DbTransaction } from "../../db";
import { MoneyDecimal, moneyString, toMoney } from "../../lib/money";
import { storage } from "../../storage";
import { type ErpVoucherLine } from "../accounting/erp-voucher-posting/erpVoucherPosting";
import { recordDeductionSourceTx } from "./advanceDeductionSources";
import { PayrollServiceError } from "./payrollServiceError";

export type PayrollRunItem = typeof erpPayrollRunItems.$inferSelect;

/** One salary-expense debit per worker group, creating missing group expense accounts. */
export async function groupExpenseDebits(companyId: number, runId: number, itemsByGroup: Map<string, Decimal>) {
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
export async function applyAdvanceDeductions(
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
export async function markWorkerDeductionsApplied(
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
          eq(factoryWorkerDeductions.employeeId, employeeId),
          eq(factoryWorkerDeductions.applied, false),
          inArray(factoryWorkerDeductions.id, deductionIds)
        )
      )
      .returning({ id: factoryWorkerDeductions.id });
    if (applied.length !== deductionIds.length)
      throw new PayrollServiceError(409, "Pending worker deductions changed before posting.");
  }
}
