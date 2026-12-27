import { db } from "../../db";
import { vouchers, factoryWorkerDeductions, erpPayrollRuns } from "@shared/schema";
import { and, eq, sql, isNull } from "drizzle-orm";
import { restoreRunAdvanceDeductionsTx } from "../payroll/advanceDeductionSources";

interface UndoPayrollRunInput {
  companyId: number;
  runId: number;
}

export function undoPayrollRun({ companyId, runId }: UndoPayrollRunInput) {
  return db.transaction(async (tx) => {
    // 1. Find and soft-delete the SAL- voucher tied to this run
    const salVouchers = await tx
      .select()
      .from(vouchers)
      .where(
        and(
          eq(vouchers.companyId, companyId),
          sql`${vouchers.voucherNumber} LIKE ${"SAL-" + runId + "-%"}`,
          isNull(vouchers.deletedAt)
        )
      );
    for (const v of salVouchers) {
      await tx.update(vouchers).set({ deletedAt: new Date() }).where(eq(vouchers.id, v.id));
    }

    // 2. Restore exactly this run's linked advance deductions. Month-only
    // evidence is never used: another run or a manual deduction of the
    // same month stays intact, and ambiguous legacy rows need review.
    await restoreRunAdvanceDeductionsTx(tx, companyId, runId);

    // 3. Restore one-time worker deductions applied by this ERP payroll run.
    await tx
      .update(factoryWorkerDeductions)
      .set({ applied: false, erpPayrollRunId: null })
      .where(and(eq(factoryWorkerDeductions.companyId, companyId), eq(factoryWorkerDeductions.erpPayrollRunId, runId)));

    // 4. Reset run to DRAFT
    await tx
      .update(erpPayrollRuns)
      .set({ status: "DRAFT", paymentAccountId: null, paidAt: null })
      .where(eq(erpPayrollRuns.id, runId));
  });
}
