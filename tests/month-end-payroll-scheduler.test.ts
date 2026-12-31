import { describe, expect, it } from "vitest";

import { monthEndPayrollPeriodAt } from "../server/services/scheduler/monthEndPayrollScheduler";

describe("month-end payroll period resolver", () => {
  it("waits until the final local hour of the last calendar day", () => {
    expect(monthEndPayrollPeriodAt(new Date("2026-12-31T22:59:00.000Z"), "UTC")).toBeNull();
    expect(monthEndPayrollPeriodAt(new Date("2026-12-31T23:00:00.000Z"), "UTC")).toMatchObject({
      payrollMonth: "2026-12",
      businessDate: "2026-12-31",
      timezone: "UTC",
      trigger: "month-end",
    });
  });

  it("uses the company's timezone rather than the server timezone", () => {
    expect(monthEndPayrollPeriodAt(new Date("2026-12-31T21:00:00.000Z"), "Asia/Beirut")).toMatchObject({
      payrollMonth: "2026-12",
      businessDate: "2026-12-31",
      timezone: "Asia/Beirut",
      trigger: "month-end",
    });
    expect(monthEndPayrollPeriodAt(new Date("2026-12-31T21:00:00.000Z"), "UTC")).toBeNull();
  });

  it("catches up the previous month on the first local day after a missed month-end", () => {
    expect(monthEndPayrollPeriodAt(new Date("2027-01-01T12:00:00.000Z"), "UTC")).toMatchObject({
      payrollMonth: "2026-12",
      businessDate: "2027-01-01",
      trigger: "missed-month-end-catch-up",
    });
  });

  it("keeps retrying held or missed payroll through the first seven days only", () => {
    expect(monthEndPayrollPeriodAt(new Date("2027-01-07T12:00:00.000Z"), "UTC")).toMatchObject({
      payrollMonth: "2026-12",
      trigger: "missed-month-end-catch-up",
    });
    expect(monthEndPayrollPeriodAt(new Date("2027-01-08T12:00:00.000Z"), "UTC")).toBeNull();
  });

  it("handles February in leap and non-leap years", () => {
    expect(monthEndPayrollPeriodAt(new Date("2028-02-29T23:30:00.000Z"), "UTC")?.payrollMonth).toBe("2028-02");
    expect(monthEndPayrollPeriodAt(new Date("2027-02-28T23:30:00.000Z"), "UTC")?.payrollMonth).toBe("2027-02");
  });

  it("falls back to Beirut when a company timezone is missing or invalid", () => {
    expect(monthEndPayrollPeriodAt(new Date("2026-12-31T21:00:00.000Z"), null)).toMatchObject({
      payrollMonth: "2026-12",
      timezone: "Asia/Beirut",
      timezoneFallback: false,
    });
    expect(monthEndPayrollPeriodAt(new Date("2026-12-31T21:00:00.000Z"), "Not/A_Timezone")).toMatchObject({
      payrollMonth: "2026-12",
      timezone: "Asia/Beirut",
      timezoneFallback: true,
    });
  });
});
