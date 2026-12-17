import { and, eq, inArray, isNull, lte } from "drizzle-orm";
import { employeeGroupMembers, employeeGroups, employees } from "@shared/schema";
import { salaryExpenseAccountIdentity } from "../../routes/erp-payroll/payrollGroupExpenseHeads";
import { MoneyDecimal, moneyString, parseMoneyInput, sumMoney } from "../../lib/money";
import { db } from "../../db";
import { logger } from "../../lib/logger";
import { getExchangeRateForDate } from "../../storage/accounting/exchange-rates";
import { assertApprovedZmwVoucherRate, ZambiaVoucherRateError } from "../accounting/zambia/zambiaVoucherRatePolicy";
import { createTenantDatabaseScope, runWithDatabaseScopeRuntimeContext } from "../security/databaseScopeRuntimeContext";
import { nativePayrollAmounts } from "@shared/nativeEmployeeSalary";

type EmployeeSalaryRecord = {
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
  employeeCode: string;
  employeeName: string;
  reason:
    | "MID_MONTH_START_REQUIRES_PRORATION_POLICY"
    | "MULTIPLE_ACTIVE_EMPLOYEE_GROUPS"
    | "MISSING_OR_INVALID_SALARY"
    | "INVALID_NATIVE_SALARY"
    | "APPROVED_ZMW_RATE_UNAVAILABLE";
};

export type MonthlyPayrollCalculation = {
  companyId: number;
  payrollMonth: string;
  payrollDate: string;
  rows: MonthlyPayrollCalculationRow[];
  held: MonthlyPayrollCalculationHold[];
  totalEmployees: number;
  calculatedEmployees: number;
  heldEmployees: number;
  totalBaseSalary: string;
  totalNetPay: string;
  currency: "USD";
};

type EmployeeGroupRow = { employeeId: number; groupName: string };

function payrollPeriodEnd(payrollMonth: string): string {
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(payrollMonth)) {
    throw new Error("Payroll month must use YYYY-MM.");
  }
  const [year, month] = payrollMonth.split("-").map(Number);
  return new Date(Date.UTC(year, month, 0)).toISOString().slice(0, 10);
}

function payrollPeriodStart(payrollMonth: string): string {
  payrollPeriodEnd(payrollMonth);
  return `${payrollMonth}-01`;
}

function groupMembershipsByEmployee(rows: EmployeeGroupRow[]): Map<number, string[]> {
  const groups = new Map<number, Set<string>>();
  for (const row of rows) {
    const name = row.groupName.trim();
    if (!name) continue;
    const current = groups.get(row.employeeId) ?? new Set<string>();
    current.add(name);
    groups.set(row.employeeId, current);
  }
  return new Map([...groups].map(([employeeId, names]) => [employeeId, [...names].sort()]));
}

function hold(
  employee: EmployeeSalaryRecord,
  reason: MonthlyPayrollCalculationHold["reason"]
): MonthlyPayrollCalculationHold {
  return {
    employeeId: employee.id,
    employeeCode: employee.code,
    employeeName: `${employee.firstName} ${employee.lastName}`.trim(),
    reason,
  };
}

function buildSalaryRow(
  employee: EmployeeSalaryRecord,
  groupName: string | null,
  salary: { baseSalary: string; nativeSalaryZmw: string | null; nativeNetPayZmw: string | null; rate: string | null }
): MonthlyPayrollCalculationRow {
  const group = groupName?.trim() || "__default__";
  const expense = salaryExpenseAccountIdentity(group);
  return {
    employeeId: employee.id,
    employeeCode: employee.code,
    employeeName: `${employee.firstName} ${employee.lastName}`.trim(),
    employeeType: employee.employeeType,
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
 * Calculate one company's fixed monthly salaries without attendance, bonuses,
 * advances, vouchers, or balance changes. Mid-month hires are held until the
 * owner-approved proration rule is defined; silently paying a full or partial
 * month would invent a payroll policy.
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
  const payrollStart = payrollPeriodStart(payrollMonth);
  const groups = input.activeGroupsByEmployee ?? new Map<number, string[]>();
  const rows: MonthlyPayrollCalculationRow[] = [];
  const held: MonthlyPayrollCalculationHold[] = [];

  for (const employee of employeeRows) {
    if (employee.companyId !== companyId || !employee.active || employee.deletedAt) continue;
    if (employee.joinDate > payrollDate) continue;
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
      if (!native || native.lte(0)) {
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

    const salary = parseMoneyInput(employee.monthlySalary);
    if (!salary || salary.lte(0)) {
      held.push(hold(employee, "MISSING_OR_INVALID_SALARY"));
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
    totalEmployees: employeeRows.filter((employee) => employee.companyId === companyId && employee.active && !employee.deletedAt && employee.joinDate <= payrollDate).length,
    calculatedEmployees: rows.length,
    heldEmployees: held.length,
    totalBaseSalary: moneyString(total),
    totalNetPay: moneyString(total),
    currency: "USD",
  };
}

/** Read and calculate one company under its tenant scope; no records are written. */
export async function calculateCompanyMonthlyPayroll(
  companyId: number,
  payrollMonth: string
): Promise<MonthlyPayrollCalculation> {
  const payrollDate = payrollPeriodEnd(payrollMonth);
  return runWithDatabaseScopeRuntimeContext(createTenantDatabaseScope(companyId), async () => {
    const employeeRows = await db
      .select({
        id: employees.id,
        companyId: employees.companyId,
        code: employees.code,
        firstName: employees.firstName,
        lastName: employees.lastName,
        joinDate: employees.joinDate,
        employeeType: employees.employeeType,
        monthlySalary: employees.monthlySalary,
        monthlySalaryZmw: employees.monthlySalaryZmw,
        active: employees.active,
        deletedAt: employees.deletedAt,
      })
      .from(employees)
      .where(
        and(
          eq(employees.companyId, companyId),
          eq(employees.active, true),
          isNull(employees.deletedAt),
          lte(employees.joinDate, payrollDate)
        )
      )
      .orderBy(employees.id);

    const employeeIds = employeeRows.map((employee) => employee.id);
    const groupRows = employeeIds.length
      ? await db
          .select({ employeeId: employeeGroupMembers.employeeId, groupName: employeeGroups.name })
          .from(employeeGroupMembers)
          .innerJoin(employeeGroups, eq(employeeGroupMembers.employeeGroupId, employeeGroups.id))
          .where(
            and(
              eq(employeeGroups.companyId, companyId),
              eq(employeeGroups.active, true),
              inArray(employeeGroupMembers.employeeId, employeeIds)
            )
          )
      : [];
    const groups = groupMembershipsByEmployee(groupRows);

    const hasNativeSalaries = employeeRows.some((employee) => employee.monthlySalaryZmw != null);
    let approvedZmwRate: string | null = null;
    if (hasNativeSalaries) {
      const recorded = await getExchangeRateForDate(companyId, "USD", "ZMW", payrollDate);
      if (recorded) {
        try {
          approvedZmwRate =
            (await assertApprovedZmwVoucherRate(companyId, payrollDate, "ZMW", String(recorded.rate))) ?? null;
        } catch (error) {
          if (!(error instanceof ZambiaVoucherRateError)) throw error;
        }
      }
    }

    return calculateMonthlySalaryRows({
      companyId,
      payrollMonth,
      employees: employeeRows,
      activeGroupsByEmployee: groups,
      approvedZmwRate,
    });
  });
}

/** Used by the month-end scheduler; each company's failure is isolated. */
export async function calculateMonthEndPayrollCandidates(
  candidates: Array<{ companyId: number; payrollMonth: string }>
): Promise<{
  calculations: MonthlyPayrollCalculation[];
  failedCompanyIds: number[];
}> {
  const calculations: MonthlyPayrollCalculation[] = [];
  const failedCompanyIds: number[] = [];
  for (const candidate of candidates) {
    try {
      calculations.push(await calculateCompanyMonthlyPayroll(candidate.companyId, candidate.payrollMonth));
    } catch (error: unknown) {
      failedCompanyIds.push(candidate.companyId);
      logger.error("Monthly payroll calculation failed for company", {
        module: "scheduler",
        action: "automaticMonthlyPayroll",
        companyId: candidate.companyId,
        payrollMonth: candidate.payrollMonth,
        error,
      });
    }
  }
  return { calculations, failedCompanyIds };
}

/** Small pure helper used by tests to prove money aggregation remains cents-exact. */
export function monthlyPayrollBaseTotal(rows: MonthlyPayrollCalculationRow[]): string {
  return moneyString(sumMoney(rows.map((row) => new MoneyDecimal(row.baseSalary))));
}
