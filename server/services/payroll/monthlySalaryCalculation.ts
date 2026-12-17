import { moneyString, parseMoneyInput, sumMoney } from "../../lib/money";
import { salaryExpenseAccountIdentity } from "../../routes/erp-payroll/payrollGroupExpenseHeads";
import { nativePayrollAmounts } from "@shared/nativeEmployeeSalary";

export type EmployeeSalaryRecord = {
  id: number;
  companyId: number;
  code: string;
  firstName: string;
  lastName: string;
  joinDate: string;
  employeeType: string;
  monthlySalary: string | null;
  monthlySalaryZmw: string | null;
  active: boolean;
  deletedAt: Date | null;
};

export type MonthlyPayrollCalculationRow = {
  employeeId: number;
  employeeCode: string;
  employeeName: string;
  employeeType: string;
  joinDate: string;
  groupName: string | null;
  salaryExpenseAccountCode: string;
  salaryExpenseAccountName: string;
  salaryCurrency: "USD" | "ZMW";
  baseSalary: string;
  netPay: string;
  deduction: "0.00";
  payrollDeduction: "0.00";
  nativeSalaryZmw: string | null;
  nativeNetPayZmw: string | null;
  salaryExchangeRate: string | null;
};

export type MonthlyPayrollCalculationHold = {
  employeeId: number;
  joinDate: string;
  employeeCode: string;
  employeeName: string;
  reason:
    | "MID_MONTH_START_REQUIRES_PRORATION_POLICY"
    | "MULTIPLE_ACTIVE_EMPLOYEE_GROUPS"
    | "MISSING_OR_INVALID_SALARY"
    | "INVALID_NATIVE_SALARY"
    | "APPROVED_ZMW_RATE_UNAVAILABLE";
};

export type MonthlyPayrollCalculationSkipped = {
  employeeId: number;
  joinDate: string;
  employeeCode: string;
  employeeName: string;
  reason: "NO_SALARY_CONFIGURED";
};

export type MonthlyPayrollCalculation = {
  companyId: number;
  payrollMonth: string;
  payrollDate: string;
  rows: MonthlyPayrollCalculationRow[];
  held: MonthlyPayrollCalculationHold[];
  skipped: MonthlyPayrollCalculationSkipped[];
  totalEmployees: number;
  calculatedEmployees: number;
  heldEmployees: number;
  skippedEmployees: number;
  totalBaseSalary: string;
  totalNetPay: string;
  currency: "USD";
};

/** Return YYYY-MM-DD for the final calendar day of a validated payroll month. */
export function payrollPeriodEnd(payrollMonth: string): string {
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(payrollMonth)) {
    throw new Error("Payroll month must use YYYY-MM.");
  }
  const [year, month] = payrollMonth.split("-").map(Number);
  return new Date(Date.UTC(year, month, 0)).toISOString().slice(0, 10);
}

function hold(
  employee: EmployeeSalaryRecord,
  reason: MonthlyPayrollCalculationHold["reason"]
): MonthlyPayrollCalculationHold {
  return {
    employeeId: employee.id,
    joinDate: employee.joinDate,
    employeeCode: employee.code,
    employeeName: `${employee.firstName} ${employee.lastName}`.trim(),
    reason,
  };
}

function skipNoSalary(employee: EmployeeSalaryRecord): MonthlyPayrollCalculationSkipped {
  return {
    employeeId: employee.id,
    joinDate: employee.joinDate,
    employeeCode: employee.code,
    employeeName: `${employee.firstName} ${employee.lastName}`.trim(),
    reason: "NO_SALARY_CONFIGURED",
  };
}

function buildSalaryRow(
  employee: EmployeeSalaryRecord,
  groupName: string | null,
  salary: { baseSalary: string; nativeSalaryZmw: string | null; nativeNetPayZmw: string | null; rate: string | null }
): MonthlyPayrollCalculationRow {
  const expense = salaryExpenseAccountIdentity(groupName?.trim() || "__default__");
  return {
    employeeId: employee.id,
    employeeCode: employee.code,
    employeeName: `${employee.firstName} ${employee.lastName}`.trim(),
    employeeType: employee.employeeType,
    joinDate: employee.joinDate,
    groupName,
    salaryExpenseAccountCode: expense.code,
    salaryExpenseAccountName: expense.name,
    salaryCurrency: salary.nativeSalaryZmw == null ? "USD" : "ZMW",
    baseSalary: salary.baseSalary,
    netPay: salary.baseSalary,
    deduction: "0.00",
    payrollDeduction: "0.00",
    nativeSalaryZmw: salary.nativeSalaryZmw,
    nativeNetPayZmw: salary.nativeNetPayZmw,
    salaryExchangeRate: salary.rate,
  };
}

/**
 * Calculate fixed monthly salary only. No attendance, bonuses, advances,
 * vouchers or balance changes. Mid-month hires are held until an approved
 * proration rule exists; a full or partial month is never guessed.
 */
export function calculateMonthlySalaryRows(input: {
  companyId: number;
  payrollMonth: string;
  employees: EmployeeSalaryRecord[];
  activeGroupsByEmployee?: Map<number, string[]>;
  approvedZmwRate?: string | null;
}): MonthlyPayrollCalculation {
  const { companyId, payrollMonth, employees: employeeRows } = input;
  const payrollDate = payrollPeriodEnd(payrollMonth);
  const payrollStart = `${payrollMonth}-01`;
  const groups = input.activeGroupsByEmployee ?? new Map<number, string[]>();
  const rows: MonthlyPayrollCalculationRow[] = [];
  const held: MonthlyPayrollCalculationHold[] = [];
  const skipped: MonthlyPayrollCalculationSkipped[] = [];

  for (const employee of employeeRows) {
    if (employee.companyId !== companyId || employee.employeeType !== "Employee" || !employee.active || employee.deletedAt) continue;
    if (employee.joinDate > payrollDate) continue;

    // No salary is an intentional exclusion, not a company-level payroll error.
    // Apply this before group/proration checks so unpaid employees never block
    // colleagues with valid monthly salaries.
    if (employee.monthlySalaryZmw != null) {
      const native = parseMoneyInput(employee.monthlySalaryZmw);
      if (native?.eq(0)) {
        skipped.push(skipNoSalary(employee));
        continue;
      }
    } else if (employee.monthlySalary == null || employee.monthlySalary.trim() === "") {
      skipped.push(skipNoSalary(employee));
      continue;
    } else {
      const monthly = parseMoneyInput(employee.monthlySalary);
      if (monthly?.eq(0)) {
        skipped.push(skipNoSalary(employee));
        continue;
      }
    }
    if (employee.joinDate > payrollStart && employee.joinDate <= payrollDate) {
      held.push(hold(employee, "MID_MONTH_START_REQUIRES_PRORATION_POLICY"));
      continue;
    }

    const employeeGroups = groups.get(employee.id) ?? [];
    if (employeeGroups.length > 1) {
      held.push(hold(employee, "MULTIPLE_ACTIVE_EMPLOYEE_GROUPS"));
      continue;
    }

    if (employee.monthlySalaryZmw != null) {
      const native = parseMoneyInput(employee.monthlySalaryZmw);
      if (!native) {
        held.push(hold(employee, "INVALID_NATIVE_SALARY"));
        continue;
      }
      if (native.eq(0)) {
        skipped.push(skipNoSalary(employee));
        continue;
      }
      if (native.lt(0)) {
        held.push(hold(employee, "INVALID_NATIVE_SALARY"));
        continue;
      }
      if (!input.approvedZmwRate) {
        held.push(hold(employee, "APPROVED_ZMW_RATE_UNAVAILABLE"));
        continue;
      }
      try {
        const amounts = nativePayrollAmounts(native.toFixed(2), input.approvedZmwRate, "0", "0");
        const base = parseMoneyInput(amounts.baseSalary);
        if (!base || base.lte(0)) {
          held.push(hold(employee, "INVALID_NATIVE_SALARY"));
          continue;
        }
        rows.push(
          buildSalaryRow(employee, employeeGroups[0] ?? null, {
            baseSalary: moneyString(base),
            nativeSalaryZmw: native.toFixed(2),
            nativeNetPayZmw: amounts.nativeNetPayZmw,
            rate: input.approvedZmwRate,
          })
        );
      } catch {
        held.push(hold(employee, "APPROVED_ZMW_RATE_UNAVAILABLE"));
      }
      continue;
    }

    if (employee.monthlySalary == null || employee.monthlySalary.trim() === "") {
      skipped.push({
        employeeId: employee.id,
        employeeCode: employee.code,
        employeeName: `${employee.firstName} ${employee.lastName}`.trim(),
        reason: "NO_SALARY_CONFIGURED",
      });
      continue;
    }
    const salary = parseMoneyInput(employee.monthlySalary);
    if (!salary) {
      held.push(hold(employee, "INVALID_SALARY"));
      continue;
    }
    if (salary.eq(0)) {
      skipped.push({
        employeeId: employee.id,
        employeeCode: employee.code,
        employeeName: `${employee.firstName} ${employee.lastName}`.trim(),
        reason: "NO_SALARY_CONFIGURED",
      });
      continue;
    }
    if (salary.lt(0)) {
      held.push(hold(employee, "INVALID_SALARY"));
      continue;
    }
    rows.push(
      buildSalaryRow(employee, employeeGroups[0] ?? null, {
        baseSalary: moneyString(salary),
        nativeSalaryZmw: null,
        nativeNetPayZmw: null,
        rate: null,
      })
    );
  }

  const total = sumMoney(rows.map((row) => row.baseSalary));
  return {
    companyId,
    payrollMonth,
    payrollDate,
    rows,
    held,
    skipped,
    totalEmployees: employeeRows.filter(
      (employee) =>
        employee.companyId === companyId && employee.employeeType === "Employee" && employee.active && !employee.deletedAt && employee.joinDate <= payrollDate
    ).length,
    calculatedEmployees: rows.length,
    heldEmployees: held.length,
    skippedEmployees: skipped.length,
    totalBaseSalary: moneyString(total),
    totalNetPay: moneyString(total),
    currency: "USD",
  };
}

