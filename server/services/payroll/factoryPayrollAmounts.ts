// Extracted from ./factoryPayrollUpdate.ts
import type Decimal from "decimal.js";
import { and, eq } from "drizzle-orm";
import { factoryPayrolls } from "@shared/schema";
import type { DatabaseOrTransaction } from "../../db";
import { MoneyDecimal, parseMoneyInput, toMoney } from "../../lib/money";
import { PayrollServiceError } from "./payrollServiceError";
import {
  getProductionBonusTotalsForPayrollIds,
  prepareProductionBonusesForPayroll,
} from "./productionBonusPayrollService";

export type FactoryPayroll = typeof factoryPayrolls.$inferSelect;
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
export async function loadPayroll(db: DatabaseOrTransaction, id: number, companyId: number): Promise<FactoryPayroll> {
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

export async function productionBonusTotals(db: DatabaseOrTransaction, id: number, status: string | undefined) {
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
export function resolveBonuses(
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
export function computeAmounts(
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
