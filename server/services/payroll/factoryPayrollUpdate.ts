/**
 * Factory payroll row update (PATCH /api/factory/payroll/:id).
 *
 * Replaces the loadFactoryPayrollForUpdate → resolveFactoryPayrollProductionBonus
 * → computeFactoryPayrollUpdate step chain: one function with typed input and
 * output that throws `PayrollServiceError` / `HttpError` for refusals.
 */
import type Decimal from "decimal.js";
import { and, eq } from "drizzle-orm";
import { factoryDaybookEntries, factoryPayrolls, factoryWorkers } from "@shared/schema";
import type { Database, DbTransaction } from "../../db";
import { HttpError } from "../../lib/httpError";
import { MoneyDecimal, parseMoneyInput, toMoney } from "../../lib/money";
import { logAudit } from "../../routes/helpers/auditHelpers";
import { findOrCreateLedger, rebuildPayrollGenVoucher } from "../../routes/payroll/_payrollAccountingHelper";
import { writeDaybookEntry } from "../factory/factoryDaybookWriter";
import {
  FACTORY_PAYROLL_PAYMENT_ACCOUNT_REQUIRED,
  postFactoryPayrollPaymentVoucherTx,
  removeFactoryPayrollPaymentVouchersTx,
  resolveFactoryPayrollPaymentAccountTx,
} from "./factoryPayrollPaymentVoucher";
import { PayrollServiceError } from "./payrollServiceError";
import {
  getProductionBonusTotalsForPayrollIds,
  prepareProductionBonusesForPayroll,
} from "./productionBonusPayrollService";
import { defined } from "@shared/defined";

type FactoryPayroll = typeof factoryPayrolls.$inferSelect;
type MoneyInput = string | number | null | undefined;

/** The request body fields (see updateFactoryPayrollInput). */
export interface FactoryPayrollChanges {
  bonuses?: MoneyInput;
  otherBonuses?: MoneyInput;
  deductions?: MoneyInput;
  advances?: MoneyInput;
  overtimeHours?: MoneyInput;
  overtimePay?: MoneyInput;
  notes?: string | null;
  status?: string;
  paymentSource?: string | null;
  paymentDate?: string | null;
  paymentReference?: string | null;
  effectiveDate?: string | null;
  cashAccountId?: string | number | null;
}

export interface UpdateFactoryPayrollInput {
  id: number;
  companyId: number;
  changes: FactoryPayrollChanges;
  /** The caller's "today" (x-client-date), the entry date unless a PAID update names a payment date. */
  clientDate: string;
  actor: { userId: string; username: string };
}

/** The payroll row (after production-bonus preparation, which can change its bonus and net). */
async function loadPayroll(db: Database, id: number, companyId: number): Promise<FactoryPayroll> {
  const where = and(eq(factoryPayrolls.id, id), eq(factoryPayrolls.companyId, companyId));
  const [existing] = await db.select().from(factoryPayrolls).where(where);
  if (!existing) throw new PayrollServiceError(404, "Payroll record not found");
  await prepareProductionBonusesForPayroll(db, id);
  // Preparation may reattach a previously-approved orphan allocation and
  // adjust total bonus/net. Use a fresh row as the adjustment baseline.
  const [current] = await db.select().from(factoryPayrolls).where(where);
  if (!current) throw new PayrollServiceError(404, "Payroll record not found");
  return current;
}

const EMPTY_PRODUCTION_TOTALS = {
  approved: 0,
  pending: 0,
  rejected: 0,
  totalSuggested: 0,
  pendingCount: 0,
  approvedCount: 0,
  rejectedCount: 0,
};

async function productionBonusTotals(db: Database, id: number, status: string | undefined) {
  const totals = (await getProductionBonusTotalsForPayrollIds(db, [id])).get(id) ?? EMPTY_PRODUCTION_TOTALS;
  if ((status === "APPROVED" || status === "PAID") && totals.pendingCount > 0) {
    throw new PayrollServiceError(
      409,
      `Decide the ${totals.pendingCount} pending production bonus item(s) before approving or paying this payroll.`,
      { pendingProductionBonus: totals.pending.toFixed(2) }
    );
  }
  return totals;
}

/** The new total bonus: the approved production bonus plus "other", or a total no lower than the approved part. */
function resolveBonuses(
  current: FactoryPayroll,
  changes: FactoryPayrollChanges,
  approved: number,
  approvedExact: Decimal
) {
  if (changes.otherBonuses !== undefined) {
    const parsedOther = parseMoneyInput(changes.otherBonuses);
    if (!parsedOther || parsedOther.lessThan(0)) throw new PayrollServiceError(400, "Other bonus must be 0 or more");
    return approvedExact.plus(parsedOther);
  }
  if (changes.bonuses !== undefined) {
    const parsedTotal = parseMoneyInput(changes.bonuses);
    if (!parsedTotal || parsedTotal.lessThan(approvedExact.minus(0.001))) {
      throw new PayrollServiceError(
        400,
        `Total bonuses cannot be lower than the approved production bonus ($${approved.toFixed(2)}).`
      );
    }
    return parsedTotal;
  }
  return toMoney(current.bonuses);
}

/** New amounts and net salary; request values are read the way parseFloat reads them. */
function computeAmounts(
  current: FactoryPayroll,
  changes: FactoryPayrollChanges,
  updatedBonuses: Decimal,
  approvedExact: Decimal
) {
  const oldBonuses = toMoney(current.bonuses);
  const oldDeductions = toMoney(current.deductions);
  const oldAdvances = toMoney(current.advances);
  const oldOvertimePay = toMoney(current.overtimePay);
  const { deductions, advances, overtimeHours, overtimePay, notes, status } = changes;
  const updatedDeductions = deductions !== undefined ? parseMoneyInput(deductions) : oldDeductions;
  const updatedAdvances = advances !== undefined ? parseMoneyInput(advances) : oldAdvances;
  const updatedOvertimeHours =
    overtimeHours !== undefined ? parseMoneyInput(overtimeHours) : toMoney(current.overtimeHours);
  const updatedOvertimePay = overtimePay !== undefined ? parseMoneyInput(overtimePay) : oldOvertimePay;

  if (!updatedBonuses || !updatedDeductions || !updatedAdvances || !updatedOvertimeHours || !updatedOvertimePay) {
    throw new PayrollServiceError(400, "Payroll numeric values are invalid");
  }

  const netSalaryExact = toMoney(current.netSalary)
    .plus(updatedBonuses.minus(oldBonuses))
    .minus(updatedDeductions.minus(oldDeductions))
    .minus(updatedAdvances.minus(oldAdvances))
    .plus(updatedOvertimePay.minus(oldOvertimePay))
    .toDecimalPlaces(2, MoneyDecimal.ROUND_HALF_UP);
  const otherBonusExact = MoneyDecimal.max(0, updatedBonuses.minus(approvedExact));

  const updateData: Partial<typeof factoryPayrolls.$inferInsert> = {
    bonuses: updatedBonuses.toFixed(2),
    deductions: updatedDeductions.toFixed(2),
    advances: updatedAdvances.toFixed(2),
    overtimeHours: updatedOvertimeHours.toFixed(2),
    overtimePay: updatedOvertimePay.toFixed(2),
    netSalary: netSalaryExact.toFixed(2),
  };
  if (notes !== undefined) updateData.notes = notes;
  if (status !== undefined) updateData.status = status;
  if (status === "APPROVED") updateData.approvedAt = new Date();
  return { updatedDeductions, netSalaryExact, netSalary: netSalaryExact.toNumber(), otherBonusExact, updateData };
}

/** Everything the transaction needs, decided and checked before it opens. */
interface FactoryPayrollUpdatePlan {
  input: UpdateFactoryPayrollInput;
  current: FactoryPayroll;
  updateData: Partial<typeof factoryPayrolls.$inferInsert>;
  updatedBonuses: Decimal;
  updatedDeductions: Decimal;
  approvedBonusExact: Decimal;
  otherBonusExact: Decimal;
  netSalaryExact: Decimal;
  netSalary: number;
  financialChanged: boolean;
  statusChanged: boolean;
  markingPaid: boolean;
  unmarkingPaid: boolean;
  payableAccountId: number | null;
}

async function planFactoryPayrollUpdate(db: Database, input: UpdateFactoryPayrollInput) {
  const { id, companyId, changes } = input;
  const { bonuses, otherBonuses, deductions, advances, overtimePay, status, cashAccountId } = changes;
  const current = await loadPayroll(db, id, companyId);
  const productionTotals = await productionBonusTotals(db, id, status);
  const approvedBonusExact = toMoney(productionTotals.approved);
  const updatedBonuses = resolveBonuses(current, changes, productionTotals.approved, approvedBonusExact);
  const amounts = computeAmounts(current, changes, updatedBonuses, approvedBonusExact);

  const financialChanged =
    bonuses !== undefined ||
    otherBonuses !== undefined ||
    deductions !== undefined ||
    advances !== undefined ||
    overtimePay !== undefined;
  const statusChanged = status !== undefined && status !== current.status;
  const markingPaid = statusChanged && status === "PAID";
  const unmarkingPaid = statusChanged && current.status === "PAID";
  const netChanged = !amounts.netSalaryExact.equals(toMoney(current.netSalary));

  // A paid payroll's amounts are what its payment voucher paid; changing them
  // would leave the payment and the payable apart.
  if (current.status === "PAID" && !unmarkingPaid && netChanged) {
    throw new PayrollServiceError(409, "This payroll is paid. Un-mark the payment before changing its amounts.");
  }
  // Owner decision (wave 7): marking PAID posts the payment voucher, so the
  // paying cash or bank account is required.
  if (markingPaid && (cashAccountId === undefined || cashAccountId === null || cashAccountId === "")) {
    throw new PayrollServiceError(400, FACTORY_PAYROLL_PAYMENT_ACCOUNT_REQUIRED);
  }
  const payableAccount = markingPaid
    ? await findOrCreateLedger(current.companyId, "Payroll Payable", "Liability")
    : null;
  const plan: FactoryPayrollUpdatePlan = {
    input,
    current,
    ...amounts,
    updatedBonuses,
    approvedBonusExact,
    financialChanged,
    statusChanged,
    markingPaid,
    unmarkingPaid,
    payableAccountId: payableAccount?.id ?? null,
  };
  return { plan, pendingProductionBonus: productionTotals.pending };
}

/** Payment voucher and daybook row for PAID, or a status-change daybook row. */
async function recordStatusChangeTx(
  tx: DbTransaction,
  plan: FactoryPayrollUpdatePlan,
  entryDate: string,
  paidCashAccountId: number | null
) {
  const { current, input, netSalary } = plan;
  const { id, changes } = input;
  if (changes.status !== "PAID") {
    await writeDaybookEntry(tx, {
      companyId: current.companyId,
      txDate: entryDate,
      txType: "PAYROLL_STATUS_CHANGE",
      referenceId: id,
      referenceTable: "factory_payrolls",
      description: `Payroll #${id} status changed from ${current.status} to ${changes.status}`,
      amountCurrency: netSalary,
      amountUsd: netSalary,
    });
    return;
  }
  const [worker] = await tx
    .select({ fullName: factoryWorkers.fullName })
    .from(factoryWorkers)
    .where(eq(factoryWorkers.id, current.workerId));
  await postFactoryPayrollPaymentVoucherTx(tx, {
    companyId: current.companyId,
    payrollId: id,
    workerName: worker?.fullName?.trim() || `Worker #${current.workerId}`,
    periodStart: current.periodStart,
    periodEnd: current.periodEnd,
    netSalary: plan.netSalaryExact,
    payableAccountId: defined(plan.payableAccountId, "payroll payable account"),
    cashAccountId: defined(paidCashAccountId, "payroll payment account"),
    paymentDate: entryDate,
  });
  const source = changes.paymentSource || "Cash";
  const ref = changes.paymentReference ? ` | Ref: ${changes.paymentReference}` : "";
  await writeDaybookEntry(tx, {
    companyId: current.companyId,
    txDate: entryDate,
    txType: "PAYROLL_PAYMENT",
    referenceId: id,
    referenceTable: "factory_payrolls",
    description: `Payroll payment via ${source}${ref} — Payroll #${id}`,
    amountCurrency: netSalary,
    amountUsd: netSalary,
    metaJson: JSON.stringify({
      paymentSource: source,
      paymentReference: changes.paymentReference || null,
      cashAccountId: paidCashAccountId,
    }),
    effectiveDate: changes.effectiveDate || null,
  });
}

/** The audit row's changes: only the fields this request changed. */
function auditedChanges(plan: FactoryPayrollUpdatePlan, paidCashAccountId: number | null) {
  const { current, input } = plan;
  const { bonuses, otherBonuses, deductions, status, notes } = input.changes;
  return {
    ...(bonuses !== undefined || otherBonuses !== undefined
      ? {
          bonuses: { old: current.bonuses ?? null, new: plan.updatedBonuses.toFixed(2) },
          productionBonus: { old: null, new: plan.approvedBonusExact.toFixed(2) },
          otherBonus: { old: null, new: plan.otherBonusExact.toFixed(2) },
        }
      : {}),
    ...(deductions !== undefined
      ? { deductions: { old: current.deductions ?? null, new: plan.updatedDeductions.toFixed(2) } }
      : {}),
    ...(plan.statusChanged ? { status: { old: current.status, new: status } } : {}),
    ...(plan.markingPaid || plan.unmarkingPaid
      ? { cashAccountId: { old: current.cashAccountId ?? null, new: paidCashAccountId } }
      : {}),
    ...(notes !== undefined ? { notes: { old: current.notes ?? null, new: notes } } : {}),
  };
}

/**
 * The payroll row, its accrual (PAYROLL-GEN), the payment voucher (posted on
 * PAID, removed on un-mark), the daybook rows and the audit row, in one transaction.
 */
async function applyFactoryPayrollUpdateTx(tx: DbTransaction, plan: FactoryPayrollUpdatePlan) {
  const { current, input, updateData } = plan;
  const { id, companyId, changes } = input;
  const [locked] = await tx
    .select({ status: factoryPayrolls.status })
    .from(factoryPayrolls)
    .where(and(eq(factoryPayrolls.id, id), eq(factoryPayrolls.companyId, companyId)))
    .for("update");
  if (!locked) throw new HttpError(404, "Payroll record not found");
  if (locked.status !== current.status) {
    throw new HttpError(409, "Payroll changed concurrently. Reload and try again.");
  }

  const entryDate = changes.status === "PAID" && changes.paymentDate ? changes.paymentDate : input.clientDate;
  let paidCashAccountId: number | null = null;
  if (plan.markingPaid) {
    paidCashAccountId = await resolveFactoryPayrollPaymentAccountTx(
      tx,
      current.companyId,
      changes.cashAccountId,
      defined(plan.payableAccountId, "payroll payable account")
    );
    updateData.paidAt = new Date(entryDate);
    updateData.cashAccountId = paidCashAccountId;
  }
  if (plan.unmarkingPaid) {
    updateData.paidAt = null;
    updateData.cashAccountId = null;
  }

  const [row] = await tx
    .update(factoryPayrolls)
    .set(updateData)
    .where(and(eq(factoryPayrolls.id, id), eq(factoryPayrolls.companyId, companyId)))
    .returning();

  if (plan.financialChanged) {
    await rebuildPayrollGenVoucher(tx, current.companyId, current.periodStart, current.periodEnd);
  }
  if (plan.unmarkingPaid) {
    await removeFactoryPayrollPaymentVouchersTx(tx, current.companyId, id);
    await tx
      .delete(factoryDaybookEntries)
      .where(
        and(
          eq(factoryDaybookEntries.companyId, current.companyId),
          eq(factoryDaybookEntries.referenceId, id),
          eq(factoryDaybookEntries.referenceTable, "factory_payrolls"),
          eq(factoryDaybookEntries.txType, "PAYROLL_PAYMENT")
        )
      );
  }
  if (plan.statusChanged) await recordStatusChangeTx(tx, plan, entryDate, paidCashAccountId);

  await logAudit(
    {
      userId: input.actor.userId,
      username: input.actor.username,
      companyId: current.companyId,
      action: "update",
      tableName: "factory_payrolls",
      recordId: id,
      recordIdentifier: `Payroll #${id} (Worker #${current.workerId})`,
      changes: auditedChanges(plan, paidCashAccountId),
    },
    tx
  );
  return row;
}

/** Apply the changes; returns the updated row with its bonus split. */
export async function updateFactoryPayroll(db: Database, input: UpdateFactoryPayrollInput) {
  const { plan, pendingProductionBonus } = await planFactoryPayrollUpdate(db, input);
  const updated = await db.transaction((tx) => applyFactoryPayrollUpdateTx(tx, plan));
  return {
    ...updated,
    productionBonus: plan.approvedBonusExact.toFixed(2),
    pendingProductionBonus: pendingProductionBonus.toFixed(2),
    otherBonuses: plan.otherBonusExact.toFixed(2),
  };
}
