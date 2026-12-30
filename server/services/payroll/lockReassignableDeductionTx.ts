// Extracted from ./closedAdvanceDeductionCorrection.ts
import { hasRolePermission } from "@shared/accessControlV2RolePermissions";
import { and, eq, sql } from "drizzle-orm";
import { salaryAdvanceDeductionSources, salaryAdvanceDeductions, salaryAdvances } from "@shared/schema";
import type { DbTransaction } from "../../db";
import { toMoney } from "../../lib/money";
import { sourceRefuse, type SourceActor } from "../accounting/managementSourceRevisions";
import { assertTransactionCompanyScope } from "../security/transactionCompanyScope";
import { lockCompanyShared } from "../../lib/companyLocks";

export type ReassignInput = {
  companyId: number;
  deductionId: number;
  targetAdvanceId: number;
  reason: string;
  actor: SourceActor;
};

export async function beginReassignmentTx(tx: DbTransaction, input: ReassignInput) {
  const { companyId, actor } = input;
  const reason = input.reason?.trim();
  if (!hasRolePermission(actor.role, "company.privileged") || !actor.userId)
    sourceRefuse("An authorized administrator must reassign deductions.");
  if (!reason || reason.length > 1000) sourceRefuse("A reason is required.");
  await assertTransactionCompanyScope(tx, companyId);
  await lockCompanyShared(tx, "closedPeriod", companyId);
  await tx.execute(
    sql`SELECT pg_advisory_xact_lock(hashtext(${"advance-reassign:" + companyId + ":" + input.deductionId}))`
  );
  return reason;
}

/** Lock the deduction to move and prove it has a reassignable source. */
export async function lockReassignableDeductionTx(tx: DbTransaction, companyId: number, deductionId: number) {
  const [original] = await tx
    .select({
      id: salaryAdvanceDeductions.id,
      advanceId: salaryAdvanceDeductions.salaryAdvanceId,
      month: salaryAdvanceDeductions.payrollMonth,
      amount: salaryAdvanceDeductions.deductionAmount,
      employeeId: salaryAdvances.employeeId,
    })
    .from(salaryAdvanceDeductions)
    .innerJoin(salaryAdvances, eq(salaryAdvances.id, salaryAdvanceDeductions.salaryAdvanceId))
    .where(and(eq(salaryAdvances.companyId, companyId), eq(salaryAdvanceDeductions.id, deductionId)))
    .for("update");
  if (!original || !toMoney(original.amount).gt(0))
    sourceRefuse("Choose a recorded positive deduction of this company.");
  const [source] = await tx
    .select()
    .from(salaryAdvanceDeductionSources)
    .where(eq(salaryAdvanceDeductionSources.deductionId, original.id));
  if (!source) sourceRefuse("Attribute this legacy deduction in the deduction review before reassigning it.");
  if (source.sourceKind === "correction" && source.correctsDeductionId == null)
    sourceRefuse("A payroll correction row is changed through its payroll correction.");
  const already = await tx
    .select({ id: salaryAdvanceDeductionSources.deductionId })
    .from(salaryAdvanceDeductionSources)
    .where(eq(salaryAdvanceDeductionSources.correctsDeductionId, original.id));
  if (already.length) sourceRefuse("This deduction was already reassigned; reassign its replacement instead.");
  return { original, source };
}

type ReassignableDeduction = Awaited<ReturnType<typeof lockReassignableDeductionTx>>;

export async function lockReassignTargetTx(
  tx: DbTransaction,
  companyId: number,
  targetAdvanceId: number,
  { original, source }: ReassignableDeduction
) {
  const [target] = await tx
    .select()
    .from(salaryAdvances)
    .where(and(eq(salaryAdvances.companyId, companyId), eq(salaryAdvances.id, targetAdvanceId)))
    .for("update");
  if (!target || target.id === original.advanceId) sourceRefuse("Choose a different salary advance of this company.");
  if (source.payrollRunId != null && target.employeeId !== original.employeeId) {
    sourceRefuse(
      "A payroll deduction was withheld from this employee's pay and can only move between that employee's advances."
    );
  }
  return target;
}
