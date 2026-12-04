import { and, eq } from "drizzle-orm";
import type Decimal from "decimal.js";
import { factoryAdvanceRepayments, factoryPayrolls, factoryWorkerAdvances } from "@shared/schema";
import type { DatabaseOrTransaction } from "../../db";
import { MoneyDecimal, toMoney } from "../../lib/money";

export async function loadFactoryAdvanceReconciliation(
  reader: DatabaseOrTransaction,
  companyId: number,
  lockAdvances = false
) {
  const advanceQuery = reader
    .select()
    .from(factoryWorkerAdvances)
    .where(
      and(eq(factoryWorkerAdvances.companyId, companyId), eq(factoryWorkerAdvances.repaymentType, "salary_deduction"))
    )
    .orderBy(factoryWorkerAdvances.advanceDate, factoryWorkerAdvances.id);
  const advances = await (lockAdvances ? advanceQuery.for("update") : advanceQuery);

  const repayments = await reader
    .select({
      advanceId: factoryAdvanceRepayments.advanceId,
      payrollId: factoryAdvanceRepayments.payrollId,
      amount: factoryAdvanceRepayments.amount,
    })
    .from(factoryAdvanceRepayments)
    .where(eq(factoryAdvanceRepayments.companyId, companyId));
  const payrolls = await reader
    .select({ id: factoryPayrolls.id, workerId: factoryPayrolls.workerId, advances: factoryPayrolls.advances })
    .from(factoryPayrolls)
    .where(eq(factoryPayrolls.companyId, companyId));

  const zero = new MoneyDecimal(0);
  const paidByAdvance = new Map<number, Decimal>();
  const linkedByPayroll = new Map<number, Decimal>();
  for (const rep of repayments) {
    const amount = toMoney(rep.amount);
    paidByAdvance.set(rep.advanceId, (paidByAdvance.get(rep.advanceId) ?? zero).plus(amount));
    if (rep.payrollId !== null) {
      linkedByPayroll.set(rep.payrollId, (linkedByPayroll.get(rep.payrollId) ?? zero).plus(amount));
    }
  }

  // A modern payroll records its deductions per advance. Only any historical
  // deduction without an allocation still needs to be applied oldest-first.
  const unallocatedByWorker = new Map<number, Decimal>();
  for (const pr of payrolls) {
    const unallocated = toMoney(pr.advances).minus(linkedByPayroll.get(pr.id) ?? zero);
    if (unallocated.gt(0)) {
      unallocatedByWorker.set(pr.workerId, (unallocatedByWorker.get(pr.workerId) ?? zero).plus(unallocated));
    }
  }

  return advances.map((advance) => {
    const balance = MoneyDecimal.max(0, toMoney(advance.amount).minus(paidByAdvance.get(advance.id) ?? zero));
    const available = unallocatedByWorker.get(advance.workerId) ?? zero;
    const deduction = MoneyDecimal.min(balance, available);
    unallocatedByWorker.set(advance.workerId, available.minus(deduction));
    const remaining = balance.minus(deduction);
    const newBalance = remaining.toFixed(2);
    const newFullyPaid = remaining.isZero();
    return {
      advanceId: advance.id,
      workerId: advance.workerId,
      advanceDate: advance.advanceDate,
      originalAmount: advance.amount,
      currentBalance: toMoney(advance.remainingBalance).toFixed(2),
      newBalance,
      currentFullyPaid: advance.fullyPaid,
      newFullyPaid,
      changed: advance.remainingBalance !== newBalance || advance.fullyPaid !== newFullyPaid,
    };
  });
}
