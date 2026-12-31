import { describe, expect, it } from "vitest";
import Decimal from "decimal.js";
import { buildSplitVoucherSchedule } from "../shared/splitVoucherSchedule";

describe("split voucher schedules", () => {
  it("creates 12 equal month-end journals for an annual prepaid expense", () => {
    const periods = buildSplitVoucherSchedule({ startDate: "2027-01-01", endDate: "2027-12-31", total: "12000" });
    expect(periods).toHaveLength(12);
    expect(periods[1]).toEqual({ date: "2027-02-28", amount: "1000.00" });
    expect(periods.at(-1)).toEqual({ date: "2027-12-31", amount: "1000.00" });
  });
  it("uses leap-year February and the actual final date, with exact rounding", () => {
    const periods = buildSplitVoucherSchedule({ startDate: "2028-01-15", endDate: "2028-03-10", total: "100.00" });
    expect(periods).toEqual([
      { date: "2028-01-31", amount: "33.33" },
      { date: "2028-02-29", amount: "33.33" },
      { date: "2028-03-10", amount: "33.34" },
    ]);
    expect(periods.reduce((sum, p) => sum.plus(p.amount), new Decimal(0)).toFixed(2)).toBe("100.00");
  });
  it("rejects invalid dates, backwards periods, zero installments and excessive spans", () => {
    for (const [startDate, endDate, total] of [
      ["2027-02-30", "2027-03-01", "1"],
      ["2027-02-01", "2027-01-01", "1"],
      ["2027-01-01", "2027-12-31", "0.01"],
      ["2027-01-01", "2037-01-01", "10000"],
      ["2027-01-01", "2027-02-01", "10.001"],
    ])
      expect(() => buildSplitVoucherSchedule({ startDate, endDate, total })).toThrow();
  });
});


describe("full prepaid coverage months", () => {
  it("splits annual insurance from November 18 into exactly twelve periods", () => {
    const periods = buildSplitVoucherSchedule({
      startDate: "2026-11-18", endDate: "2027-11-17", coverageMonths: 12, total: "11800",
    });
    expect(periods).toHaveLength(12);
    expect(periods[0]).toEqual({ date: "2026-12-17", amount: "983.33" });
    expect(periods.at(-1)).toEqual({ date: "2027-11-17", amount: "983.37" });
    expect(periods.reduce((sum, p) => sum.plus(p.amount), new Decimal(0)).toFixed(2)).toBe("11800.00");
  });

  it("handles short months without drift and rejects conflicting end dates", () => {
    const input = { startDate: "2028-01-31", endDate: "2028-03-30", coverageMonths: 2, total: "100" };
    expect(buildSplitVoucherSchedule(input).map((p) => p.date)).toEqual(["2028-02-29", "2028-03-30"]);
    expect(() => buildSplitVoucherSchedule({ ...input, endDate: "2028-03-31" })).toThrow();
  });
});
