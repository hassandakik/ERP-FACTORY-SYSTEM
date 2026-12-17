import { describe, expect, it } from "vitest";
import { buildHistoricalRentAllocation } from "../server/services/rental/historicalRentAllocation";

describe("historical rent payment allocation", () => {
  const months = ["2026-02", "2026-03", "2026-04"];
  it("conserves the exact book cost while settling whole CFA months", () => {
    const allocations = buildHistoricalRentAllocation({
      bookUsd: "3947.00",
      historicalCfaPerUsd: "570.053204966",
      monthlyCfa: "750000",
      settlementCfa: "2250000",
      periods: months,
    });
    expect(allocations.months.map((a) => a.bookUsd)).toEqual(["1315.67", "1315.67", "1315.66"]);
    expect(allocations.months.map((a) => a.cfa)).toEqual(["750000.00", "750000.00", "750000.00"]);
  });
  it("refuses a rate that does not match the booked cash and obligation", () => {
    expect(() =>
      buildHistoricalRentAllocation({
        bookUsd: "3947.00",
        historicalCfaPerUsd: "600",
        monthlyCfa: "750000",
        settlementCfa: "2250000",
        periods: months,
      })
    ).toThrow("HISTORICAL_FX_DOES_NOT_RECONCILE");
  });
  it("refuses duplicate or skipped months", () => {
    expect(() =>
      buildHistoricalRentAllocation({
        bookUsd: "3947.00",
        historicalCfaPerUsd: "570.053204966",
        monthlyCfa: "750000",
        settlementCfa: "2250000",
        periods: [months[0], months[0], months[2]],
      })
    ).toThrow("RENTAL_PERIODS_NOT_CONTIGUOUS");
  });
});

describe("whole USD settlements", () => {
  const periods = ["2026-05", "2026-06", "2026-07"];
  it.each([
    ["4018.00", "560", "80.000000000000"],
    ["3763.00", "598", "274.000000000000"],
    ["3676.00", "612", "-288.000000000000"],
  ])("keeps the original USD %s and separate CFA residual", (bookUsd, historicRate, residual) => {
    const result = buildHistoricalRentAllocation({
      bookUsd,
      historicalCfaPerUsd: historicRate,
      monthlyCfa: "750000",
      settlementCfa: "2250000",
      periods,
    });
    expect(result.roundingResidualCfa).toBe(residual);
    expect(result.months.reduce((sum, month) => sum + Math.round(Number(month.bookUsd) * 100), 0)).toBe(
      Math.round(Number(bookUsd) * 100)
    );
    expect(result.months.map((month) => month.cfa)).toEqual(["750000.00", "750000.00", "750000.00"]);
  });
  it("refuses a residual outside the exact half-dollar rounding interval", () => {
    expect(() =>
      buildHistoricalRentAllocation({
        bookUsd: "3675.00",
        historicalCfaPerUsd: "612",
        monthlyCfa: "750000",
        settlementCfa: "2250000",
        periods,
      })
    ).toThrow("HISTORICAL_FX_DOES_NOT_RECONCILE");
  });
});

it("accepts only the half-up direction at an exact half-dollar tie", () => {
  const evidence = {
    historicalCfaPerUsd: "100",
    monthlyCfa: "350",
    settlementCfa: "1050",
    periods: ["2026-04", "2026-05", "2026-06"],
  };
  expect(buildHistoricalRentAllocation({ ...evidence, bookUsd: "11" }).roundingResidualCfa).toBe("50.000000000000");
  expect(() => buildHistoricalRentAllocation({ ...evidence, bookUsd: "10" })).toThrow(
    "HISTORICAL_FX_DOES_NOT_RECONCILE"
  );
});
