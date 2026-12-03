import { describe, expect, it, vi } from "vitest";
import { currentEmployeeSalaryUsd, employeeSalaryInZmw, nativePayrollAmounts } from "../shared/nativeEmployeeSalary";
import { payrollPaymentLines } from "../server/routes/erp-payroll/payrollPaymentCurrency";

vi.mock("../server/storage", () => ({ storage: {} }));

describe("native Kwacha salary", () => {
  const employee = { monthlySalary: "139.53", monthlySalaryZmw: "3000.00" };
  it("keeps the entered amount exact when exchange rates change", () => {
    for (const [rate, usd] of [["21.5", "139.53"], ["25", "120.00"], ["20", "150.00"]]) {
      expect(currentEmployeeSalaryUsd(employee, rate)).toBe(usd);
      expect(employeeSalaryInZmw(employee, rate)).toBe("3000.00");
    }
    expect(employeeSalaryInZmw({ monthlySalary: "139.53" }, "21.5")).toBe("2999.90");
  });

  it("preserves exact ngwee and computes net from native gross", () => {
    expect(nativePayrollAmounts("3000.00", "21.5", "0", "0")).toEqual({
      baseSalary: "139.53", netPay: "139.53", nativeNetPayZmw: "3000.00"
    });
    expect(nativePayrollAmounts("3000.01", "21.5", "10", "5")).toEqual({
      baseSalary: "139.54", netPay: "124.54", nativeNetPayZmw: "2677.51"
    });
    expect(nativePayrollAmounts("3000.00", "21.5", "200", "0").nativeNetPayZmw).toBe("0.00");
  });

  it("posts the original native payment rather than back-converting rounded dollars", () => {
    const lines = payrollPaymentLines([
      { ledgerAccountId: 1, debit: "3000.00" },
      { ledgerAccountId: 2, credit: "3000.00" },
    ], "21.5", "native");
    expect(lines.map(line => line.transaction?.amount?.toString())).toEqual(["3000", "3000"]);
    expect(lines.map(line => line.transaction?.rate)).toEqual(["21.5", "21.5"]);
  });

  it("leaves old USD-only salaries unchanged", () => {
    expect(currentEmployeeSalaryUsd({ monthlySalary: "100.00" }, "25")).toBe("100.00");
    expect(employeeSalaryInZmw({ monthlySalary: "100.00" }, "25")).toBe("2500.00");
  });
});
