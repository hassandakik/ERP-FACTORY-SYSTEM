import { db } from "../../db";
import { sql, and, eq } from "drizzle-orm";
import { salaryAdvances } from "@shared/schema";
import { HttpError } from "../../lib/httpError";
import { toMoney } from "../../lib/money";
import { recordManualAdvanceDeductionTx } from "../payroll/salaryAdvanceManualDeduction";

interface DeductSalaryAdvanceInput {
  advanceId: number;
  companyId: number;
  parsed: { payrollMonth: string; deductionAmount: string };
  sessionUserId: string | undefined;
  sessionUsername: string | undefined;
}

export function deductSalaryAdvance({
  advanceId,
  companyId,
  parsed,
  sessionUserId,
  sessionUsername,
}: DeductSalaryAdvanceInput) {
  return db.transaction(async (tx) => {
    // Keep deduction and worker corrections serializable on the advance row.
    await tx.execute(sql`SELECT id FROM salary_advances
          WHERE id = ${advanceId} AND company_id = ${companyId} FOR UPDATE`);
    const [advance] = await tx
      .select()
      .from(salaryAdvances)
      .where(and(eq(salaryAdvances.id, advanceId), eq(salaryAdvances.companyId, companyId)));
    if (!advance) throw new HttpError(404, "Salary advance not found");
    if (advance.fullyPaid) throw new HttpError(400, "Salary advance is already fully paid");

    const deductionAmount = toMoney(parsed.deductionAmount);
    const remainingBalance = toMoney(advance.remainingBalance);
    if (deductionAmount.greaterThan(remainingBalance)) {
      throw new HttpError(400, `Deduction amount cannot exceed remaining balance of ${remainingBalance}`);
    }
    const { newRemainingBalance, fullyPaid } = await recordManualAdvanceDeductionTx(tx, {
      companyId,
      advanceId,
      employeeId: advance.employeeId,
      payrollMonth: parsed.payrollMonth,
      deductionAmount: parsed.deductionAmount,
      remainingBalance,
      deducted: deductionAmount,
      linkedBy: String(sessionUserId ?? sessionUsername ?? "user"),
    });
    return {
      message: "Deduction recorded successfully",
      newRemainingBalance: newRemainingBalance.toFixed(2),
      fullyPaid,
    };
  });
}
