import { and, eq } from "drizzle-orm";
import type Decimal from "decimal.js";

import type { DbTransaction } from "../../db";
import { recordDeductionSourceTx } from "../../services/payroll/advanceDeductionSources";
import { salaryAdvanceDeductions, salaryAdvances } from "@shared/schema";
import { isPaidOff } from "./salaryAdvanceReconcile";

/** Record one manual deduction row with its permanent "manual" source link
 * and lower the advance balance by the deducted amount. */
export async function recordManualAdvanceDeductionTx(
  tx: DbTransaction,
  p: {
    companyId: number;
    advanceId: number;
    employeeId: number;
    payrollMonth: string;
    deductionAmount: string;
    remainingBalance: Decimal;
    deducted: Decimal;
    linkedBy: string;
  }
) {
  const { companyId, advanceId } = p;
  const [recorded] = await tx
    .insert(salaryAdvanceDeductions)
    .values({
      salaryAdvanceId: advanceId,
      payrollMonth: p.payrollMonth,
      deductionAmount: p.deductionAmount,
    })
    .returning({ id: salaryAdvanceDeductions.id });
  await recordDeductionSourceTx(tx, {
    companyId,
    employeeId: p.employeeId,
    deductionId: recorded.id,
    kind: "manual",
    evidence: "manual salary advance deduction",
    linkedBy: p.linkedBy,
  });
  const newRemainingBalance = p.remainingBalance.minus(p.deducted);
  const fullyPaid = isPaidOff(newRemainingBalance);
  await tx
    .update(salaryAdvances)
    .set({
      remainingBalance: newRemainingBalance.toFixed(2),
      fullyPaid,
    })
    .where(and(eq(salaryAdvances.id, advanceId), eq(salaryAdvances.companyId, companyId)));
  return { newRemainingBalance, fullyPaid };
}
