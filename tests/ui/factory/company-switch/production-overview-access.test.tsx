/**
 * Production Overview (useDailyProductionReport) reads worker attendance and
 * the monthly salary summary only with Factory access that names the selected
 * company, and a company switch re-reads every figure for the new company
 * instead of showing the previous company's.
 *
 * Replaces the source-text checks in the old
 * tests/factory-unification-permission-cache-followup.test.ts:
 *   - "scopes production overview access, financial and attendance reads"
 *     (company-scoped my-access, `hasFactoryAccess === true` gate, and
 *     company keys for production-value-report, workers/attendance-report and
 *     monthly-salary-summary).
 */
import { act, cleanup, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { useDailyProductionReport } from "@/pages/factory/dailyproductionreport/useDailyProductionReport";
import {
  COMPANY_A,
  COMPANY_B,
  fullAccessFor,
  perCompany,
  renderHookWithCompanySwitch,
  type CompanySwitchOptions,
} from "./companySwitchHarness";

const REPORT = "/api/factory/production-value-report";
const ATTENDANCE = "/api/factory/workers/attendance-report";
const SALARY = "/api/factory/monthly-salary-summary";

const report = (statusValue: number) => ({
  summary: { statusValue, profitValue: statusValue / 2 },
  rows: [],
});
const attendance = (name: string) => ({
  dates: [{ date: "2026-06-15", isWeekend: false }],
  workers: [
    {
      id: 1,
      employeeCode: "W1",
      fullName: name,
      baseSalary: "3000",
      salaryType: "monthly",
      transportAllowance: "0",
      attendance: { "2026-06-15": "P" },
      paidSalary: "0",
    },
  ],
});
const salary = (paid: number) => ({
  currentDay: 15,
  daysInMonth: 30,
  totalWorkerBaseSalary: 3000,
  totalWorkerTransport: 0,
  totalWorkerPaid: paid,
  totalEmployeeMonthlySalary: 0,
  totalEmployeeBalance: 0,
  workerBreakdown: [],
  employeeBreakdown: [],
});

function mount(options: CompanySwitchOptions = {}) {
  return renderHookWithCompanySwitch(() => useDailyProductionReport(), {
    ...options,
    api: (api, server) => {
      api.get(REPORT, perCompany(server, { [COMPANY_A]: report(100), [COMPANY_B]: report(200) }));
      api.get(ATTENDANCE, perCompany(server, { [COMPANY_A]: attendance("Alpha"), [COMPANY_B]: attendance("Bravo") }));
      api.get(SALARY, perCompany(server, { [COMPANY_A]: salary(11), [COMPANY_B]: salary(22) }));
      options.api?.(api, server);
    },
  });
}

const settle = () => act(() => new Promise((resolve) => setTimeout(resolve, 50)));

afterEach(() => cleanup());

describe("Production Overview reads", () => {
  it("holds attendance and salary reads until same-company access has loaded", async () => {
    let release: () => void = () => undefined;
    const gate = new Promise<void>((resolve) => (release = resolve));
    const { api } = mount({
      access: (companyId) => async () => {
        await gate;
        return fullAccessFor(companyId);
      },
    });
    // Production totals do not depend on payroll permissions.
    await waitFor(() => expect(api.callsTo("GET", REPORT)).not.toHaveLength(0));
    await settle();
    expect(api.callsTo("GET", ATTENDANCE)).toHaveLength(0);
    expect(api.callsTo("GET", SALARY)).toHaveLength(0);

    await act(async () => release());
    await waitFor(() => expect(api.callsTo("GET", ATTENDANCE)).not.toHaveLength(0));
    await waitFor(() => expect(api.callsTo("GET", SALARY)).not.toHaveLength(0));
  });

  it("never reads attendance or salaries with access that names another company", async () => {
    const { api, result } = mount({ access: () => fullAccessFor(999) });
    await waitFor(() => expect(api.callsTo("GET", "/api/factory/my-access")).not.toHaveLength(0));
    await waitFor(() => expect(result.current.statusValue).toBe(100));
    await settle();
    expect(api.callsTo("GET", ATTENDANCE)).toHaveLength(0);
    expect(api.callsTo("GET", SALARY)).toHaveLength(0);
    expect(result.current.attendanceData).toBeUndefined();
    expect(result.current.monthlySalarySummary).toBeUndefined();
  });

  it("never reads them when the access answer denies Factory access", async () => {
    const { api } = mount({ access: (companyId) => ({ ...fullAccessFor(companyId), hasFactoryAccess: false }) });
    await waitFor(() => expect(api.callsTo("GET", "/api/factory/my-access")).not.toHaveLength(0));
    await waitFor(() => expect(api.callsTo("GET", REPORT)).not.toHaveLength(0));
    await settle();
    expect(api.callsTo("GET", ATTENDANCE)).toHaveLength(0);
    expect(api.callsTo("GET", SALARY)).toHaveLength(0);
  });

  it("re-reads access, production, attendance and salaries for the new company after a switch", async () => {
    const { api, result, switchCompany } = mount();
    await waitFor(() => {
      expect(result.current.statusValue).toBe(100);
      expect(result.current.attendanceData?.workers[0].fullName).toBe("Alpha");
      expect(result.current.monthlySalarySummary?.totalWorkerPaid).toBe(11);
    });
    const before = {
      access: api.callsTo("GET", "/api/factory/my-access").length,
      report: api.callsTo("GET", REPORT).length,
      attendance: api.callsTo("GET", ATTENDANCE).length,
      salary: api.callsTo("GET", SALARY).length,
    };

    switchCompany();
    // Company A's figures are never shown under company B, even while B loads.
    expect(result.current.statusValue).not.toBe(100);
    expect(result.current.attendanceData?.workers[0].fullName).not.toBe("Alpha");
    expect(result.current.monthlySalarySummary?.totalWorkerPaid).not.toBe(11);

    await waitFor(() => {
      expect(result.current.statusValue).toBe(200);
      expect(result.current.attendanceData?.workers[0].fullName).toBe("Bravo");
      expect(result.current.monthlySalarySummary?.totalWorkerPaid).toBe(22);
    });
    expect(api.callsTo("GET", "/api/factory/my-access").length).toBeGreaterThan(before.access);
    expect(api.callsTo("GET", REPORT).length).toBeGreaterThan(before.report);
    expect(api.callsTo("GET", ATTENDANCE).length).toBeGreaterThan(before.attendance);
    expect(api.callsTo("GET", SALARY).length).toBeGreaterThan(before.salary);
  });
});
