// Extracted from ./registerDaybookEntryVoidRoute.ts (the void transaction and its payroll/advance/employee cascades).
import { hasRolePermissionIgnoringCase } from "@shared/accessControlV2RolePermissions";
import type { Request } from "express";
import { db, type DbTransaction } from "../../../db";
import { writeDaybookEntry } from "../../../services/factory/helpers/factoryRecordHelpers";
import {
  accountingPostingRequests,
  employees,
  factoryAdvanceRepayments,
  factoryDaybookEntries,
  factoryPayrolls,
  factoryWorkerAdvances,
  voucherEntries,
  vouchers,
} from "@shared/schema";
import { and, desc, eq, inArray, sql } from "drizzle-orm";
import type Decimal from "decimal.js";
import { MoneyDecimal, toMoney } from "../../../lib/money";
import {
  retireVouchersTx,
  sessionRetirementActor,
} from "../../../services/accounting/voucher-retirement/voucherRetirement";
import { cancelFxAgentSettlementVoucherTx } from "../../../services/factory/fxAgentSettlementCancellation";
import { EMPLOYEE_CASH_POSTING_SOURCE_TYPES, voucherFxRate } from "./daybookEditPolicy";

type EmployeeVoucherEntry = typeof voucherEntries.$inferSelect;

/** The voucher being voided, the optional real daybook row, and the request it came from. */
export type DaybookVoidContext = ({ req: Request } | { actor: { userId: string; username: string } }) & {
  companyId: number;
  voucherId: number;
  daybookEntryId: number | null;
  voucher: typeof vouchers.$inferSelect;
  today: string;
};

/** Only Admin, Owner and Developer sessions may void vouchers. */
export function isVoucherVoidingRole(role: string): role is "admin" | "owner" | "developer" {
  return hasRolePermissionIgnoringCase(role, "company.privileged");
}

/**
 * The voucher a daybook row id points at: a negative id is a voucher-backed
 * synthetic row; a positive id must be this company's voucher-backed entry.
 */
export async function resolveDaybookVoidTarget(
  id: string,
  companyId: number
): Promise<{ voucherId: number; daybookEntryId: number | null } | { status: 400 | 404; message: string }> {
  const rawId = Number(id);
  if (isNaN(rawId)) return { status: 400, message: "Invalid entry ID" };
  if (rawId < 0) {
    return { voucherId: Math.abs(rawId), daybookEntryId: null };
  }
  const [entry] = await db
    .select()
    .from(factoryDaybookEntries)
    .where(and(eq(factoryDaybookEntries.id, rawId), eq(factoryDaybookEntries.companyId, companyId)));
  if (!entry) return { status: 404, message: "Daybook entry not found" };
  if (entry.referenceTable !== "vouchers" || !entry.referenceId) {
    return { status: 400, message: "This entry is not voucher-backed and cannot be voided" };
  }
  return { voucherId: entry.referenceId, daybookEntryId: entry.id };
}

/** Puts a voided payroll's salary-deduction advances back, newest first, up to its advances total. */
async function restorePayrollSalaryDeductions(
  tx: DbTransaction,
  companyId: number,
  payroll: typeof factoryPayrolls.$inferSelect
) {
  const advAmt = toMoney(payroll.advances);
  if (!advAmt.greaterThan(0)) return;
  const workerAdvances = await tx
    .select()
    .from(factoryWorkerAdvances)
    .where(
      and(
        eq(factoryWorkerAdvances.companyId, companyId),
        eq(factoryWorkerAdvances.workerId, payroll.workerId),
        eq(factoryWorkerAdvances.repaymentType, "salary_deduction")
      )
    )
    .orderBy(desc(factoryWorkerAdvances.advanceDate));

  let toRestore = advAmt;
  for (const adv of workerAdvances) {
    if (toRestore.lessThanOrEqualTo(0)) break;
    const bal = toMoney(adv.remainingBalance);
    const room = toMoney(adv.amount).minus(bal);
    if (room.lessThanOrEqualTo(0)) continue;
    const restoreAmt = MoneyDecimal.min(room, toRestore);
    const newBal = bal.plus(restoreAmt);
    await tx
      .update(factoryWorkerAdvances)
      .set({
        remainingBalance: newBal.toFixed(2),
        fullyPaid: false,
      })
      .where(eq(factoryWorkerAdvances.id, adv.id));
    toRestore = toRestore.minus(restoreAmt);
  }
}

async function reopenVoidedPayroll(tx: DbTransaction, companyId: number, payrollId: number) {
  const [payroll] = await tx
    .select()
    .from(factoryPayrolls)
    .where(and(eq(factoryPayrolls.id, payrollId), eq(factoryPayrolls.companyId, companyId)));

  await tx
    .update(factoryPayrolls)
    .set({ status: "DRAFT", cashAccountId: null, paidAt: null })
    .where(and(eq(factoryPayrolls.id, payrollId), eq(factoryPayrolls.companyId, companyId)));

  if (payroll) {
    await restorePayrollSalaryDeductions(tx, companyId, payroll);
  }
}

async function restoreVoidedRepayment(tx: DbTransaction, companyId: number, repaymentId: number) {
  const [repayment] = await tx
    .delete(factoryAdvanceRepayments)
    .where(and(eq(factoryAdvanceRepayments.id, repaymentId), eq(factoryAdvanceRepayments.companyId, companyId)))
    .returning();
  if (!repayment) return;
  await tx
    .update(factoryWorkerAdvances)
    .set({
      remainingBalance: sql`${factoryWorkerAdvances.remainingBalance} + ${repayment.amount}::numeric`,
      fullyPaid: false,
    })
    .where(and(eq(factoryWorkerAdvances.id, repayment.advanceId), eq(factoryWorkerAdvances.companyId, companyId)));
}

/** 4. Cascade effects based on voucher number pattern */
async function cascadeVoidByVoucherNumber(tx: DbTransaction, companyId: number, vNum: string) {
  const advPayMatch = vNum.match(/^PAYMENT-ADV-(\d+)-/);
  const payPayMatch = vNum.match(/^PAYMENT-PAY-(\d+)-/);
  const repayMatch = vNum.match(/^RECEIPT-REPAY-(\d+)-/);

  if (advPayMatch) {
    const advanceId = parseInt(advPayMatch[1]);
    await tx
      .update(factoryWorkerAdvances)
      .set({ cashAccountId: null })
      .where(and(eq(factoryWorkerAdvances.id, advanceId), eq(factoryWorkerAdvances.companyId, companyId)));
  } else if (payPayMatch) {
    await reopenVoidedPayroll(tx, companyId, parseInt(payPayMatch[1]));
  } else if (repayMatch) {
    await restoreVoidedRepayment(tx, companyId, parseInt(repayMatch[1]));
  }
}

/** 4b. Reverse employee balance/deposit/withdrawal for EMP-DEP, EMP-WD, EMP-PAY vouchers */
async function reverseEmployeeCashBalances(tx: DbTransaction, companyId: number, empEntries: EmployeeVoucherEntry[]) {
  // Group deltas by employeeId
  const empDeltas = new Map<number, { creditTotal: Decimal; debitTotal: Decimal }>();
  for (const entry of empEntries) {
    const empId = entry.employeeId as number;
    const d = empDeltas.get(empId) ?? { creditTotal: new MoneyDecimal(0), debitTotal: new MoneyDecimal(0) };
    d.creditTotal = d.creditTotal.plus(toMoney(entry.creditAmount));
    d.debitTotal = d.debitTotal.plus(toMoney(entry.debitAmount));
    empDeltas.set(empId, d);
  }
  for (const [empId, delta] of empDeltas) {
    const [emp] = await tx
      .select()
      .from(employees)
      .where(and(eq(employees.id, empId), eq(employees.companyId, companyId)));
    if (!emp) continue;
    // CR entries = deposits (balance went up) → reverse: subtract
    // DR entries = withdrawals/deductions (balance went down) → reverse: add back
    const newBal = toMoney(emp.currentBalance).minus(delta.creditTotal).plus(delta.debitTotal);
    const newDep = MoneyDecimal.max(0, toMoney(emp.totalDeposits).minus(delta.creditTotal));
    const newWith = MoneyDecimal.max(0, toMoney(emp.totalWithdrawals).minus(delta.debitTotal));
    await tx
      .update(employees)
      .set({
        currentBalance: newBal.toFixed(2),
        totalDeposits: newDep.toFixed(2),
        ...(delta.debitTotal.greaterThan(0) ? { totalWithdrawals: newWith.toFixed(2) } : {}),
      })
      .where(eq(employees.id, empId));
  }
}

/** Employee-linked lines and the employee cash posting identity, read before the voucher is retired. */
async function readEmployeeCashFacts(tx: DbTransaction, companyId: number, voucherId: number) {
  // 0. Read employee-linked entries BEFORE deletion so we can reverse balances
  const empEntries = await tx
    .select()
    .from(voucherEntries)
    .where(and(eq(voucherEntries.voucherId, voucherId), sql`${voucherEntries.employeeId} IS NOT NULL`));
  // Phase 22 (C) engine-numbers the employee deposit / withdrawal / bulk
  // payroll vouchers (they were EMP-DEP- / EMP-WD- / EMP-PAY-{Date.now()}),
  // so they are recognised by their posting identity as well as by the
  // legacy number (read before the retirement renames the identity key).
  const [employeeCashPosting] = await tx
    .select({ sourceType: accountingPostingRequests.sourceType })
    .from(accountingPostingRequests)
    .where(
      and(
        eq(accountingPostingRequests.companyId, companyId),
        eq(accountingPostingRequests.voucherId, voucherId),
        inArray(accountingPostingRequests.sourceType, EMPLOYEE_CASH_POSTING_SOURCE_TYPES)
      )
    )
    .limit(1);
  return { empEntries, employeeCashPosting };
}

/** 5. Write a VOIDED audit daybook entry (no voucher reference so it won't be filtered by soft-delete logic) */
async function writeVoidedAuditEntry(tx: DbTransaction, context: DaybookVoidContext) {
  const { companyId, voucherId, voucher, today } = context;
  const session = "req" in context ? context.req.session : context.actor;
  const voucherTxTypeMap: Record<string, string> = { Payment: "PAYMENT", Receipt: "RECEIPT", Journal: "JOURNAL" };
  const txTypeVal = voucherTxTypeMap[voucher.voucherType] || "JOURNAL";
  const voidTxType = `${txTypeVal}_VOIDED`;
  const amt = toMoney(voucher.totalAmount);
  const currency = voucher.currency || "USD";
  const fxRate = voucherFxRate(voucher.exchangeRate);
  const amtUsd = currency === "USD" ? amt : amt.times(fxRate);
  await writeDaybookEntry(tx, {
    companyId,
    txDate: today,
    txType: voidTxType,
    description: `VOIDED: ${voucher.description || voucher.voucherNumber} (voucher #${voucherId})`,
    currencyCode: currency,
    amountCurrency: amt.toNumber(),
    fxRateToUsd: fxRate.toNumber(),
    amountUsd: amtUsd.toNumber(),
    createdBy: session.userId || undefined,
  });
}

/**
 * Voids the voucher in one transaction. An FX agent settlement is cancelled
 * as a whole (returns true); otherwise the voucher is retired and its
 * daybook row, payroll/advance and employee balance effects are reversed.
 */
export async function voidDaybookVoucherTx(tx: DbTransaction, context: DaybookVoidContext) {
  const { companyId, voucherId, daybookEntryId, voucher, today } = context;
  const vNum = voucher.voucherNumber || "";
  // Cancel the linked native EUR payout and USD voucher together. A generic
  // voucher retirement alone would strand the wallet movement.
  const fxPaymentCancelled = await cancelFxAgentSettlementVoucherTx({
    tx,
    companyId,
    voucherId,
    actor: "req" in context ? sessionRetirementActor(context.req) : context.actor,
    asOfDate: today,
  });
  if (fxPaymentCancelled) return fxPaymentCancelled;

  const { empEntries, employeeCashPosting } = await readEmployeeCashFacts(tx, companyId, voucherId);

  // 1-2. Retire the voucher (phase 19 A, G3): soft-deleted with its lines
  // kept, number given up, posting identity released, one audit row with
  // the header and every line, in this transaction. It hard-deleted the
  // lines before soft-deleting the voucher, so the history was lost.
  await retireVouchersTx(tx, {
    companyId,
    voucherIds: [voucherId],
    reason: "factory-daybook-void",
    actor: "req" in context ? sessionRetirementActor(context.req) : context.actor,
  });

  // 3. Delete the real daybook entry if it exists
  if (daybookEntryId) {
    await tx.delete(factoryDaybookEntries).where(eq(factoryDaybookEntries.id, daybookEntryId));
  }

  await cascadeVoidByVoucherNumber(tx, companyId, vNum);

  const hasEmployeeImpact = () =>
    empEntries.length > 0 &&
    (Boolean(employeeCashPosting) ||
      vNum.startsWith("EMP-DEP-") ||
      vNum.startsWith("EMP-WD-") ||
      vNum.startsWith("EMP-PAY-"));
  if (hasEmployeeImpact()) {
    await reverseEmployeeCashBalances(tx, companyId, empEntries);
  }

  await writeVoidedAuditEntry(tx, context);
  return fxPaymentCancelled;
}
