import { describe, expect, it } from "vitest";
import Decimal from "decimal.js";
import { buildSplitVoucherSchedule } from "../shared/splitVoucherSchedule";
import { defaultCoverageEnd } from "../shared/splitCoverage";

describe("split voucher schedules", () => {
  it("creates 12 equal monthly journals for an annual prepaid expense", () => {
    const periods = buildSplitVoucherSchedule({ startDate: "2027-01-01", endDate: "2027-12-31", total: "12000" });
    expect(periods).toHaveLength(12);
    expect(periods[1]).toEqual({ date: "2027-03-01", amount: "1000.00" });
    expect(periods.at(-1)).toEqual({ date: "2027-12-31", amount: "1000.00" });
  });
  it("uses the actual final date for a partial period, with exact rounding", () => {
    const periods = buildSplitVoucherSchedule({ startDate: "2028-01-15", endDate: "2028-03-10", total: "100.00" });
    expect(periods).toEqual([
      { date: "2028-02-15", amount: "50.00" },
      { date: "2028-03-10", amount: "50.00" },
    ]);
    expect(periods.reduce((sum, p) => sum.plus(p.amount), new Decimal(0)).toFixed(2)).toBe("100.00");
  });
  it("rejects invalid dates, backwards periods, zero installments and excessive spans", () => {
    for (const [startDate, endDate, total] of [
      ["2027-02-30", "2027-03-01", "1"],
      ["2027-02-01", "2027-01-01", "1"],
      ["2027-01-01", "2027-12-31", "0.01"],
      ["2027-01-01", "2037-01-02", "10000"],
      ["2027-01-01", "2027-02-01", "10.001"],
    ])
      expect(() => buildSplitVoucherSchedule({ startDate, endDate, total })).toThrow();
  });
});

describe("full prepaid coverage months", () => {
  it("splits annual insurance from November 18 into exactly twelve periods", () => {
    const periods = buildSplitVoucherSchedule({
      startDate: "2026-11-18",
      endDate: "2027-11-17",
      coverageMonths: 12,
      total: "11800",
    });
    expect(periods).toHaveLength(12);
    expect(periods[0]).toEqual({ date: "2026-12-17", amount: "983.33" });
    expect(periods.at(-1)).toEqual({ date: "2027-11-17", amount: "983.37" });
    expect(periods.reduce((sum, p) => sum.plus(p.amount), new Decimal(0)).toFixed(2)).toBe("11800.00");
  });

  it("handles short months without drift and rejects conflicting end dates", () => {
    const input = { startDate: "2028-01-31", endDate: "2028-03-30", coverageMonths: 2, total: "100" };
    expect(buildSplitVoucherSchedule(input).map((p) => p.date)).toEqual(["2028-02-29", "2028-03-30"]);
    expect(() => buildSplitVoucherSchedule({ ...input, endDate: "2028-04-01" })).toThrow();
  });
});

describe("end date of a chosen duration", () => {
  it("ends whole calendar months on a month end and posts once in every month", () => {
    const endDate = defaultCoverageEnd("2027-01-01", 12);
    expect(endDate).toBe("2027-12-31");
    const input = { startDate: "2027-01-01", endDate, coverageMonths: 12, total: "12000" };
    const periods = buildSplitVoucherSchedule(input);
    expect(periods.map((p) => p.date)).toEqual([
      "2027-01-31",
      "2027-02-28",
      "2027-03-31",
      "2027-04-30",
      "2027-05-31",
      "2027-06-30",
      "2027-07-31",
      "2027-08-31",
      "2027-09-30",
      "2027-10-31",
      "2027-11-30",
      "2027-12-31",
    ]);
    expect(periods.every((p) => p.amount === "1000.00")).toBe(true);
    expect(defaultCoverageEnd("2028-02-01", 1)).toBe("2028-02-29");
  });

  it("keeps the same day for any other start", () => {
    expect(defaultCoverageEnd("2026-11-19", 12)).toBe("2027-11-19");
    expect(defaultCoverageEnd("2027-01-31", 1)).toBe("2027-02-28");
  });
});

describe("anniversary posting schedules", () => {
  it("matches the selected start day for custom insurance dates and presets", () => {
    const input = { startDate: "2026-11-19", endDate: "2027-11-19", total: "11800" };
    const periods = buildSplitVoucherSchedule(input);
    expect(periods.map((p) => p.date)).toEqual([
      "2026-12-19",
      "2027-01-19",
      "2027-02-19",
      "2027-03-19",
      "2027-04-19",
      "2027-05-19",
      "2027-06-19",
      "2027-07-19",
      "2027-08-19",
      "2027-09-19",
      "2027-10-19",
      "2027-11-19",
    ]);
    expect(periods.slice(0, -1).every((p) => p.amount === "983.33")).toBe(true);
    expect(periods.at(-1)?.amount).toBe("983.37");
    expect(periods.reduce((sum, p) => sum.plus(p.amount), new Decimal(0)).toFixed(2)).toBe("11800.00");
    expect(buildSplitVoucherSchedule({ ...input, coverageMonths: 12 })).toEqual(periods);
  });

  it("clamps short months without shifting the next anniversary", () => {
    expect(
      buildSplitVoucherSchedule({
        startDate: "2027-01-31",
        endDate: "2027-04-30",
        total: "300",
      }).map((p) => p.date)
    ).toEqual(["2027-02-28", "2027-03-31", "2027-04-30"]);
  });

  it("uses the selected end date once for a partial final period", () => {
    expect(
      buildSplitVoucherSchedule({
        startDate: "2026-11-19",
        endDate: "2027-01-05",
        total: "200",
      })
    ).toEqual([
      { date: "2026-12-19", amount: "100.00" },
      { date: "2027-01-05", amount: "100.00" },
    ]);
  });
});
