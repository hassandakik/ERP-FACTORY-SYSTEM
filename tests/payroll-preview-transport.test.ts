/** The payroll preview window shows the transport that the payroll run stores for a worker without attendance. */
import { describe, expect, it } from "vitest";

import { previewRowTotals } from "../client/src/pages/factory/factorypayrolltab/components/previewRowTotals";
import type { PreviewWorkerRow } from "../client/src/pages/factory/factorypayrolltab/types";
import { toMoney } from "../server/lib/money";
import { calendarTransportShares, computeWorkerPayAmounts } from "../server/routes/payroll/core/workerPayAmounts";

function stored(start: string, end: string, override: string | null) {
  return computeWorkerPayAmounts({
    worker: { baseSalary: "0", transportAllowance: "80" },
    days: 15,
    periodStart: start,
    periodEnd: end,
    attendance: [],
    bonus: toMoney(0),
    advanceBalance: toMoney(0),
    advanceOverride: null,
    transportOverride: override === null ? null : toMoney(override),
    pendingDeductions: toMoney(0),
  }).transport.toNumber();
}

function shown(start: string, end: string, monthly: string) {
  const row: PreviewWorkerRow = {
    id: 1,
    employeeCode: null,
    name: "Rima",
    position: null,
    base: 0,
    bonus: 0,
    transport: stored(start, end, null),
    transportMonthly: 80,
    transportShares: calendarTransportShares([], start, end),
    advanceDeduction: 0,
    totalAdvanceBalance: 0,
    pendingAdvances: [],
    pendingDeductions: 0,
    pendingDeductionRecords: [],
    outstandingLoans: [],
    totalLoanBalance: 0,
    net: 0,
    totalWorkingDays: 30,
    presentDays: 0,
    absentDays: 0,
    presentDates: [],
    absentDates: [],
    halfDayDates: [],
  };
  return previewRowTotals(row, { transportOverrides: { 1: monthly }, advanceOverrides: {} });
}

describe("transport of a worker without attendance", () => {
  it("covers the period, not the whole month", () => {
    expect(shown("2026-11-01", "2026-11-15", "80.00")).toMatchObject({ transportPaid: 40, net: 40 });
    expect(shown("2026-11-01", "2026-11-30", "80.00").transportPaid).toBe(80);
    expect(calendarTransportShares([{ status: "Absent" }], "2026-11-01", "2026-11-15")).toBeUndefined();
  });

  it.each([
    ["2026-11-01", "2026-11-15"],
    ["2026-11-16", "2026-11-30"],
    ["2026-12-01", "2026-12-07"],
    ["2026-12-08", "2026-12-31"],
    ["2026-12-20", "2027-01-10"],
    ["2028-02-10", "2028-02-29"],
  ])("equals the stored amount from %s to %s, also after a change", (start, end) => {
    for (const monthly of ["80.00", "0", "45", "60.01", "99.99", "123.45", "250", "300"]) {
      expect(shown(start, end, monthly).transportPaid, monthly).toBe(stored(start, end, monthly));
    }
  });
});
