import { and, eq, inArray } from "drizzle-orm";
import { factoryPayrolls } from "@shared/schema";
import type { DbTransaction } from "../../db";
import { PayrollServiceError } from "./payrollServiceError";

export const PAYROLL_ALREADY_PAID = "PAYROLL_ALREADY_PAID";

/**
 * Lock the payrolls a payment is about to settle and refuse any that are
 * already paid. The payment voucher's identity includes the payment date, so
 * without this a second payment with another date (a stale list, a second
 * device, a queued offline request) posts a second cash voucher for the same
 * payroll. A paid payroll must be undone before it can be paid again.
 * Ids that do not exist are left to the caller's own not-found handling.
 */
export async function lockUnpaidPayrollsTx(tx: DbTransaction, companyId: number, payrollIds: number[]) {
  const rows = await tx
    .select({ id: factoryPayrolls.id, status: factoryPayrolls.status })
    .from(factoryPayrolls)
    .where(and(eq(factoryPayrolls.companyId, companyId), inArray(factoryPayrolls.id, payrollIds)))
    .orderBy(factoryPayrolls.id)
    .for("update");
  const alreadyPaid = rows.filter((row) => row.status === "PAID").map((row) => row.id);
  if (alreadyPaid.length)
    throw new PayrollServiceError(409, "Payroll is already paid. Undo the payment before paying it again.", {
      code: PAYROLL_ALREADY_PAID,
      payrollIds: alreadyPaid,
    });
}
