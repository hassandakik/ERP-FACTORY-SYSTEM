import { describe, expect, it } from "vitest";

import { calculateMonthlySalaryRows } from "../server/services/payroll/monthlySalaryCalculation";

const employee = (overrides: Partial<{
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
}> = {}) => ({
  id: 1,
  companyId: 7,
  code: "EMP001",
  firstName: "Test",
  lastName: "Employee",
  joinDate: "2026-01-01",
  employeeType: "Employee",
  monthlySalary: "1250.00",
  monthlySalaryZmw: null,
  active: true,
  deletedAt: null,
  ...overrides,
});

describe("attendance-free monthly salary calculation", () => {
  it("uses the saved monthly salary without attendance or timesheet inputs", () => {
    const result = calculateMonthlySalaryRows({
      companyId: 7,
      payrollMonth: "2026-12",
      employees: [employee()],
    });

    expect(result.rows).toHaveLength(1);
    expect(result.rows[0]).toMatchObject({
      employeeId: 1,
      baseSalary: "1250.00",
      netPay: "1250.00",
      salaryCurrency: "USD",
      salaryExpenseAccountCode: "SALARY_EXPENSE",
      deduction: "0.00",
      payrollDeduction: "0.00",
    });
    expect(result.totalBaseSalary).toBe("1250.00");
    expect(result.payrollDate).toBe("2026-12-31");
  });

  it("uses the active employee group expense account", () => {
    const result = calculateMonthlySalaryRows({
      companyId: 7,
      payrollMonth: "2026-12",
      employees: [employee()],
      activeGroupsByEmployee: new Map([[1, ["Management"]]]),
    });

    expect(result.rows[0]).toMatchObject({
      groupName: "Management",
      salaryExpenseAccountCode: "SAL_EXP_MANAGEMENT",
      salaryExpenseAccountName: "Salary Expense - Management",
    });
  });

  it("converts a native ZMW salary using the supplied approved historical rate", () => {
    const result = calculateMonthlySalaryRows({
      companyId: 7,
      payrollMonth: "2026-12",
      employees: [employee({ monthlySalary: "100.00", monthlySalaryZmw: "32750.00" })],
      approvedZmwRate: "26.2",
    });

    expect(result.rows[0]).toMatchObject({
      baseSalary: "1250.00",
      netPay: "1250.00",
      salaryCurrency: "ZMW",
      nativeSalaryZmw: "32750.00",
      nativeNetPayZmw: "32750.00",
      salaryExchangeRate: "26.2",
    });
  });

  it("holds native ZMW salaries when the approved date-specific rate is missing", () => {
    const result = calculateMonthlySalaryRows({
      companyId: 7,
      payrollMonth: "2026-12",
      employees: [employee({ monthlySalaryZmw: "32750.00" })],
    });

    expect(result.rows).toHaveLength(0);
    expect(result.held[0]?.reason).toBe("APPROVED_ZMW_RATE_UNAVAILABLE");
  });

  it("skips employees with missing, blank or zero salaries without holding their company", () => {
    const result = calculateMonthlySalaryRows({
      companyId: 7,
      payrollMonth: "2026-12",
      employees: [
        employee({ id: 1, monthlySalary: null }),
        employee({ id: 2, monthlySalary: "" }),
        employee({ id: 3, monthlySalary: "0" }),
        employee({ id: 4, monthlySalary: "125.00" }),
        employee({ id: 5, monthlySalary: null, joinDate: "2026-12-15", active: true }),
        employee({ id: 6, monthlySalary: null, monthlySalaryZmw: "0" }),
      ],
      activeGroupsByEmployee: new Map([[5, ["Group A", "Group B"]]]),
    });

    expect(result.rows.map((row) => row.employeeId)).toEqual([4]);
    expect(result.held).toHaveLength(0);
    expect(result.skipped.map((row) => row.employeeId)).toEqual([1, 2, 3, 5, 6]);
    expect(result.skippedEmployees).toBe(5);
    expect(result.totalEmployees).toBe(6);
    expect(result.totalBaseSalary).toBe("125.00");
  });

  it("holds malformed or negative salary data rather than silently skipping it", () => {
    const result = calculateMonthlySalaryRows({
      companyId: 7,
      payrollMonth: "2026-12",
      employees: [
        employee({ id: 1, monthlySalary: "not-money" }),
        employee({ id: 2, monthlySalary: "-10.00" }),
        employee({ id: 3, monthlySalaryZmw: "-100.00" }),
      ],
    });

    expect(result.rows).toHaveLength(0);
    expect(result.skipped).toHaveLength(0);
    expect(result.held).toHaveLength(3);
    expect(result.held.map((row) => row.reason)).toEqual(["INVALID_SALARY", "INVALID_SALARY", "INVALID_NATIVE_SALARY"]);
  });

  it("holds mid-month hires pending an approved proration policy but pays a first-day hire a full month", () => {
    const result = calculateMonthlySalaryRows({
      companyId: 7,
      payrollMonth: "2026-12",
      employees: [
        employee({ id: 1, joinDate: "2026-12-01" }),
        employee({ id: 2, joinDate: "2026-12-15" }),
        employee({ id: 3, joinDate: "2027-01-01" }),
      ],
    });

    expect(result.rows.map((row) => row.employeeId)).toEqual([1]);
    expect(result.held).toMatchObject([{ employeeId: 2, reason: "MID_MONTH_START_REQUIRES_PRORATION_POLICY" }]);
  });

  it("holds employees assigned to multiple active groups", () => {
    const result = calculateMonthlySalaryRows({
      companyId: 7,
      payrollMonth: "2026-12",
      employees: [employee()],
      activeGroupsByEmployee: new Map([[1, ["Admin", "Management"]]]),
    });

    expect(result.rows).toHaveLength(0);
    expect(result.held[0]?.reason).toBe("MULTIPLE_ACTIVE_EMPLOYEE_GROUPS");
  });

  it("excludes Factory Worker records from ERP Employee payroll", () => {
    const result = calculateMonthlySalaryRows({
      companyId: 7,
      payrollMonth: "2026-12",
      employees: [employee({ id: 1, employeeType: "Worker" })],
    });

    expect(result.rows).toHaveLength(0);
    expect(result.totalEmployees).toBe(0);
  });

  it("excludes inactive, deleted and foreign-company employees", () => {
    const result = calculateMonthlySalaryRows({
      companyId: 7,
      payrollMonth: "2026-12",
      employees: [
        employee({ id: 1, active: false }),
        employee({ id: 2, deletedAt: new Date("2026-12-01T00:00:00Z") }),
        employee({ id: 3, companyId: 8 }),
      ],
    });

    expect(result.rows).toHaveLength(0);
    expect(result.held).toHaveLength(0);
    expect(result.totalEmployees).toBe(0);
  });

  it("aggregates salary totals exactly to cents", () => {
    const result = calculateMonthlySalaryRows({
      companyId: 7,
      payrollMonth: "2026-12",
      employees: [
        employee({ id: 1, monthlySalary: "100.10" }),
        employee({ id: 2, monthlySalary: "200.20" }),
      ],
    });

    expect(result.totalBaseSalary).toBe("300.30");
  });
});
