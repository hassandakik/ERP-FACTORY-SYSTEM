import { describe, expect, it } from "vitest";

import {
  automaticMonthlyPayrollPostingEnabled,
  buildMonthlyPayrollVoucherLines,
  isSalaryExpenseAccountType,
} from "../server/services/payroll/monthlyPayrollPostingHelpers";
import type { MonthlyPayrollCalculationRow } from "../server/services/payroll/monthlySalaryCalculation";

const row = (overrides: Partial<MonthlyPayrollCalculationRow> = {}): MonthlyPayrollCalculationRow => ({
  employeeId: 1,
  employeeCode: "EMP001",
  employeeName: "First Employee",
  employeeType: "Employee",
  joinDate: "2026-01-01",
  groupName: null,
  salaryExpenseAccountCode: "SALARY_EXPENSE",
  salaryExpenseAccountName: "Salary Expense",
  salaryCurrency: "USD",
  baseSalary: "100.10",
  netPay: "100.10",
  deduction: "0.00",
  payrollDeduction: "0.00",
  nativeSalaryZmw: null,
  nativeNetPayZmw: null,
  salaryExchangeRate: null,
  ...overrides,
});

describe("automatic monthly payroll posting", () => {
  it("accepts existing direct and indirect expense salary account classifications", () => {
    expect(isSalaryExpenseAccountType("Expense")).toBe(true);
    expect(isSalaryExpenseAccountType("Indirect Expense")).toBe(true);
    expect(isSalaryExpenseAccountType("Income")).toBe(false);
    expect(isSalaryExpenseAccountType("Asset")).toBe(false);
  });

  it("is disabled unless the explicit production opt-in is exactly true", () => {
    expect(automaticMonthlyPayrollPostingEnabled(undefined)).toBe(false);
    expect(automaticMonthlyPayrollPostingEnabled("false")).toBe(false);
    expect(automaticMonthlyPayrollPostingEnabled("TRUE")).toBe(false);
    expect(automaticMonthlyPayrollPostingEnabled("true")).toBe(true);
  });

  it("debits salary expense by group and credits each employee balance", () => {
    const rows = [
      row({ employeeId: 1, baseSalary: "100.10" }),
      row({
        employeeId: 2,
        employeeCode: "EMP002",
        employeeName: "Second Employee",
        baseSalary: "200.20",
        salaryExpenseAccountCode: "SAL_EXP_MANAGEMENT",
        salaryExpenseAccountName: "Salary Expense - Management",
        groupName: "Management",
      }),
      row({
        employeeId: 3,
        employeeCode: "EMP003",
        employeeName: "Third Employee",
        baseSalary: "50.00",
      }),
    ];
    const lines = buildMonthlyPayrollVoucherLines(
      rows,
      new Map([
        ["SALARY_EXPENSE", 101],
        ["SAL_EXP_MANAGEMENT", 102],
      ])
    );

    const debits = lines.filter((line) => line.debit != null);
    const credits = lines.filter((line) => line.credit != null);
    expect(debits).toHaveLength(2);
    expect(credits).toHaveLength(3);
    expect(debits.map((line) => line.ledgerAccountId)).toEqual([101, 102]);
    expect(credits.map((line) => line.employeeId)).toEqual([1, 2, 3]);
    expect(debits.reduce((total, line) => total + Number(line.debit), 0)).toBeCloseTo(350.3, 8);
    expect(credits.reduce((total, line) => total + Number(line.credit), 0)).toBeCloseTo(350.3, 8);
    expect(lines.every((line) => line.bankAccountId == null)).toBe(true);
    expect(lines.every((line) => line.ledgerAccountId != null || line.employeeId != null)).toBe(true);
  });

  it("refuses to build a voucher when a salary expense account was not resolved", () => {
    expect(() => buildMonthlyPayrollVoucherLines([row()], new Map())).toThrow(
      "Salary expense account SALARY_EXPENSE was not resolved."
    );
  });
});
