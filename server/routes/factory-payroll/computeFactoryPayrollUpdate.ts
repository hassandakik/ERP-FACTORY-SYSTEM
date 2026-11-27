// Extracted from ./update.ts
import type { Response } from "express";
import { factoryPayrolls } from "@shared/schema";
import type Decimal from "decimal.js";
import { MoneyDecimal, parseMoneyInput, toMoney } from "../../lib/money";
import type { loadFactoryPayrollForUpdate } from "./loadFactoryPayrollForUpdate";
import type { resolveFactoryPayrollProductionBonus } from "./resolveFactoryPayrollProductionBonus";

export function computeFactoryPayrollUpdate(
  {
    current,
    deductions,
    advances,
    overtimeHours,
    overtimePay,
    notes,
    status,
    approvedBonusExact,
  }: Pick<
    Extract<Awaited<ReturnType<typeof loadFactoryPayrollForUpdate>>, { done: false }>,
    "current" | "deductions" | "advances" | "overtimeHours" | "overtimePay" | "notes" | "status"
  > &
    Pick<
      Extract<Awaited<ReturnType<typeof resolveFactoryPayrollProductionBonus>>, { done: false }>,
      "approvedBonusExact"
    >,
  updatedBonuses: Decimal,
  res: Response
) {
  // Request values are read the way parseFloat reads them; null marks one
  // that does not parse.
  const oldBonuses = toMoney(current.bonuses);
  const oldDeductions = toMoney(current.deductions);
  const oldAdvances = toMoney(current.advances);
  const oldOvertimePay = toMoney(current.overtimePay);
  const updatedDeductions = deductions !== undefined ? parseMoneyInput(deductions) : oldDeductions;
  const updatedAdvances = advances !== undefined ? parseMoneyInput(advances) : oldAdvances;
  const updatedOvertimeHours =
    overtimeHours !== undefined ? parseMoneyInput(overtimeHours) : toMoney(current.overtimeHours);
  const updatedOvertimePay = overtimePay !== undefined ? parseMoneyInput(overtimePay) : oldOvertimePay;

  if (!updatedBonuses || !updatedDeductions || !updatedAdvances || !updatedOvertimeHours || !updatedOvertimePay) {
    return { done: true as const, value: res.status(400).json({ message: "Payroll numeric values are invalid" }) };
  }

  const netSalaryExact = toMoney(current.netSalary)
    .plus(updatedBonuses.minus(oldBonuses))
    .minus(updatedDeductions.minus(oldDeductions))
    .minus(updatedAdvances.minus(oldAdvances))
    .plus(updatedOvertimePay.minus(oldOvertimePay))
    .toDecimalPlaces(2, MoneyDecimal.ROUND_HALF_UP);
  const netSalary = netSalaryExact.toNumber();
  const otherBonusExact = MoneyDecimal.max(0, updatedBonuses.minus(approvedBonusExact));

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
  return { done: false as const, updatedDeductions, netSalaryExact, netSalary, otherBonusExact, updateData };
}
