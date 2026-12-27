/** Pay for part of a month and from attendance, native salaries that cannot be priced, and payroll bonus totals. */
import { describe, expect, it } from "vitest";
import {
  computeMonthlyPay as factoryMonthlyPay,
  computeMonthlyPayFromAttendance as factoryAttendancePay,
  countWeekdays,
  daysInMonth,
  daysInPeriod,
} from "../server/routes/factory-payroll/_helpers";
import { computeMonthlyPay, computeMonthlyPayFromAttendance } from "../server/services/payroll/core/payrollRecords";
import { calculateMonthlySalaryRows } from "../server/services/payroll/monthlySalaryCalculation";

const attendance = (...statuses: (string | null)[]) => statuses.map((status) => ({ status }));

describe("factory payroll periods", () => {
  it("counts Monday to Friday only, both ends included", () => {
    expect(countWeekdays("2026-07-06T00:00:00", "2026-07-19T00:00:00")).toBe(10);
    expect(countWeekdays("2026-07-11T00:00:00", "2026-07-12T00:00:00")).toBe(0);
  });

  it("counts both ends of a period, and the leap day of February", () => {
    expect(daysInPeriod("2026-07-01", "2026-07-31")).toBe(31);
    expect(daysInPeriod("2026-07-05", "2026-07-05")).toBe(1);
    expect(daysInMonth("2028-02-10T00:00:00")).toBe(29);
    expect(daysInMonth("2026-04-10T00:00:00")).toBe(30);
  });
});

describe.each([
  ["factory payroll", factoryMonthlyPay, factoryAttendancePay],
  ["worker payroll", computeMonthlyPay, computeMonthlyPayFromAttendance],
])("%s pay", (_label, monthly, fromAttendance) => {
  it("pays the whole salary for a whole month and a share of each month a period touches", () => {
    expect(monthly(310, "2026-07-01", "2026-07-31")).toBeCloseTo(310, 6);
    // 10 of 31 July days and 15 of 30 September days, with the whole of August between them.
    expect(monthly(300, "2026-07-22", "2026-09-15")).toBeCloseTo((300 * 10) / 31 + 300 + 150, 6);
  });

  it("pays a day for present, late and leave, half for a half day and nothing for an absence", () => {
    const rows = attendance("Present", "Late", "Leave", "Half Day", "Absent", null);
    expect(fromAttendance(310, "2026-07-01", rows)).toBeCloseTo(35, 6);
  });
});

describe("Kwacha salaries that cannot be paid", () => {
  const employee = (monthlySalaryZmw: string) => ({
    id: 1,
    companyId: 7,
    code: "EMP001",
    firstName: "Test",
    lastName: "Employee",
    joinDate: "2026-01-01",
    employeeType: "Employee",
    monthlySalary: "0.00",
    monthlySalaryZmw,
    active: true,
    deletedAt: null,
  });
  const calculate = (salary: string, approvedZmwRate: string) =>
    calculateMonthlySalaryRows({
      companyId: 7,
      payrollMonth: "2026-12",
      employees: [employee(salary)],
      approvedZmwRate,
    });

  it.each([
    ["a salary that is not a number", "none", "20", "INVALID_NATIVE_SALARY"],
    ["a salary worth less than a cent", "0.01", "20", "INVALID_NATIVE_SALARY"],
    ["a rate of zero", "2000", "0", "APPROVED_ZMW_RATE_UNAVAILABLE"],
  ])("holds %s instead of paying it", (_label, salary, rate, reason) => {
    const result = calculate(salary, rate);
    expect(result.rows).toEqual([]);
    expect(result.held).toEqual([expect.objectContaining({ employeeId: 1, reason })]);
  });

  it("pays a priced Kwacha salary at the approved rate", () => {
    const result = calculate("2000", "20");
    expect(result.held).toEqual([]);
    expect(result.rows[0]).toMatchObject({ baseSalary: "100.00", nativeSalaryZmw: "2000.00" });
  });
});
