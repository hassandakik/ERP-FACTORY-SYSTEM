// Extracted from ./closedPayrollCorrection.ts
import { erpPayrollRuns, erpPayrollRunItems } from "@shared/schema";
import { type DbTransaction } from "../../db";
import { toMoney } from "../../lib/money";
import { postErpVoucherTx, type ErpVoucherLine } from "../accounting/erp-voucher-posting/erpVoucherPosting";
import { payrollDeductionOf } from "./payrollRunItems";
import { MANAGEMENT_SOURCE_MODULE, sourceRefuse, type SourceActor } from "../accounting/managementSourceRevisions";
import { type RunAdvanceDeduction } from "./advanceDeductionSources";
import { type AdvanceDeductionEvidence } from "./closedAdvanceDeductionCorrection";

export type Item = typeof erpPayrollRunItems.$inferSelect;
type Run = typeof erpPayrollRuns.$inferSelect;
export type WorkerDeductionEvidence = { employeeId: number; sourceIds: number[]; before: string; after: string };
export type ItemCorrectionContext = {
  tx: DbTransaction;
  companyId: number;
  runId: number;
  run: Run;
  original: Item[];
  revision: number;
  date: string;
  actor: SourceActor;
  reason: string;
  runRows: Map<number, RunAdvanceDeduction[]> | null;
  workerDeductionEvidence: WorkerDeductionEvidence[];
  advanceDeductionEvidence: AdvanceDeductionEvidence[];
};
export function payrollItemsChanged(advanceDeductionEvidence: AdvanceDeductionEvidence[], old: Item[], next: Item[]) {
  return (
    advanceDeductionEvidence.some((e) => e.allocations.length > 0) ||
    next.some(
      (i, k) =>
        i.baseSalary !== old[k].baseSalary ||
        !toMoney(i.deduction).eq(old[k].deduction) ||
        !payrollDeductionOf(i).eq(payrollDeductionOf(old[k]))
    )
  );
}
export async function postPayrollCorrectionVoucherTx(ctx: ItemCorrectionContext, lines: ErpVoucherLine[]) {
  const { tx, companyId, runId, date, actor, reason, revision } = ctx;
  // A reviewed redistribution with no net ledger effect (e.g. between advances
  // or between employees of the same expense group and funding account) is
  // still a dated revision with its own evidence, just without a voucher.
  const posted = lines.length
    ? await postErpVoucherTx(tx, {
        companyId,
        voucherType: "Journal",
        voucherDate: date,
        effectiveDate: date,
        currency: "USD",
        sourceModule: MANAGEMENT_SOURCE_MODULE,
        description: "Payroll correction #" + runId,
        lines,
        source: { type: "management-payroll-correction", id: companyId + ":" + runId, revision },
        actor: { ...actor, reason },
      })
    : null;
  if (posted?.replayed) sourceRefuse("Payroll correction already posted; refresh.");
  return posted;
}
