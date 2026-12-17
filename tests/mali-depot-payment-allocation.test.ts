import { describe, expect, it } from "vitest";
import { buildHistoricalRentAllocation } from "../server/services/rental/historicalRentAllocation";

describe("historical rent payment allocation", () => {
  const months = ["2026-02", "2026-03", "2026-04"];
  it("conserves the exact book cost while settling whole CFA months", () => {
    const allocations = buildHistoricalRentAllocation({
      bookUsd: "3947.00",
      historicalCfaPerUsd: "570.053204966",
      monthlyCfa: "750000",
      periods: months,
    });
    expect(allocations.map((a) => a.bookUsd)).toEqual(["1315.67", "1315.67", "1315.66"]);
    expect(allocations.map((a) => a.cfa)).toEqual(["750000.00", "750000.00", "750000.00"]);
  });
  it("refuses a rate that does not match the booked cash and obligation", () => {
    expect(() =>
      buildHistoricalRentAllocation({
        bookUsd: "3947.00",
        historicalCfaPerUsd: "600",
        monthlyCfa: "750000",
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
        periods: [months[0], months[0], months[2]],
      })
    ).toThrow("RENTAL_PERIODS_NOT_CONTIGUOUS");
  });
});
