/**
 * Custom Net Position splits the aggregate Payroll Payable row into employee
 * rows only when the breakdown matches the report exactly (same date, same
 * company, same total) and the aggregate row is not hidden. Toggling a row
 * saves the choice per company.
 */
import { defined } from "@shared/defined";
import { useState } from "react";
import { act, renderHook } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { useCustomNetPositionPayrollSplit } from "@/pages/factory/factorynetposition/components/useCustomNetPositionPayrollSplit";
import type { BreakdownItem, FactoryNetPositionData } from "@/pages/factory/factorynetposition/detailsTypes";

const noBreakdown: BreakdownItem[] = [];
const report = {
  companyId: 7,
  onUs: {
    total: 150.25,
    breakdown: noBreakdown,
    accounts: [{ code: "EMPLOYEE_PAYROLL_PAYABLE", name: "Payroll Payable", value: 150.25 }],
  },
} as FactoryNetPositionData;
const employees = [
  { id: 1, name: "A", code: "E1", balance: 100.1 },
  { id: 2, name: "B", code: "E2", balance: 50.15 },
];
const storageKey = "factory-net-position-hidden:7";

type PayrollData = Parameters<typeof useCustomNetPositionPayrollSplit>[0]["payrollData"];

function split(payrollData: PayrollData, hidden: string[] = [], data = report, asOf = "2026-11-30") {
  return renderHook(() => {
    const [hiddenKeys, setHiddenKeys] = useState(() => new Set(hidden));
    return useCustomNetPositionPayrollSplit(
      { payrollData: payrollData, hiddenKeys, setHiddenKeys, storageKey },
      data,
      asOf
    );
  });
}

afterEach(() => localStorage.clear());

describe("Custom Net Position payroll split", () => {
  it("splits the payable into employee rows when the breakdown matches to the cent", () => {
    const { result } = split({ asOf: "2026-11-30", companyId: 7, employees });
    expect(result.current.payrollMatchesReport).toBe(true);
    expect(result.current.splitPayroll).toBe(true);
    expect(result.current.payrollEmployees).toEqual(employees);
  });

  it("keeps the aggregate row while the breakdown is missing, stale, for another company or off by a cent", () => {
    const payrolls: PayrollData[] = [
      undefined,
      { asOf: "2026-11-29", companyId: 7, employees },
      { asOf: "2026-11-30", companyId: 8, employees },
      { asOf: "2026-11-30", companyId: 7, employees: [{ id: 1, name: "A", code: "E1", balance: 150.24 }] },
      // A malformed response without an employees list.
      { asOf: "2026-11-30", companyId: 7 } as PayrollData,
    ];
    for (const payroll of payrolls) {
      const { result } = split(payroll);
      expect(result.current.splitPayroll, JSON.stringify(payroll)).toBe(false);
      expect(result.current.payrollEmployees).toEqual([]);
    }
  });

  it("matches an empty breakdown to a report without a payroll row", () => {
    const noPayroll = { ...report, onUs: { ...report.onUs, accounts: [] } } as FactoryNetPositionData;
    const { result } = split({ asOf: "2026-11-30", companyId: 7, employees: [] }, [], noPayroll);
    expect(result.current.payrollRow).toBeUndefined();
    expect(result.current.payrollMatchesReport).toBe(true);
  });

  it("keeps a hidden aggregate hidden and saves each toggle for the company", () => {
    const { result } = split({ asOf: "2026-11-30", companyId: 7, employees }, ["onUs:Payroll Payable"]);
    expect(result.current.payrollMatchesReport).toBe(true);
    expect(result.current.splitPayroll).toBe(false);

    act(() => result.current.toggleKey("onUs:Payroll Payable"));
    expect(result.current.splitPayroll).toBe(true);
    expect(JSON.parse(defined(localStorage.getItem(storageKey), "localStorage.getItem(storageKey)"))).toEqual([]);

    act(() => result.current.toggleKey("forUs:Cash"));
    expect(JSON.parse(defined(localStorage.getItem(storageKey), "localStorage.getItem(storageKey)"))).toEqual([
      "forUs:Cash",
    ]);
  });
});
