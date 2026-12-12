// Extracted from ./bulk-delete.ts
import type { DbTransaction } from "../../db";
import { erpPayrollRuns, factoryWorkerDeductions } from "@shared/schema";
import { restoreRunAdvanceDeductionsTx } from "../../services/payroll/advanceDeductionSources";
import { eq, and } from "drizzle-orm";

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
  await restoreRunAdvanceDeductionsTx(tx, companyId, payRunId);
  // Same as the run undo: one-time worker deductions applied by this run
  // become pending again, so a later re-payment cannot skip or double them.
  await tx
    .update(factoryWorkerDeductions)
    .set({ applied: false, erpPayrollRunId: null })
    .where(
      and(eq(factoryWorkerDeductions.companyId, companyId), eq(factoryWorkerDeductions.erpPayrollRunId, payRunId))
    );
  await tx
    .update(erpPayrollRuns)
    .set({ status: "DRAFT", paymentAccountId: null, paidAt: null })
    .where(eq(erpPayrollRuns.id, payRunId));
}
