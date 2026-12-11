import { describe, expect, it } from "vitest";
import { getDashboardFinancialStatus } from "./dashboardFinancialStatus";

const base = {
  profitLoading: false,
  profitError: false,
  hasProfitData: true,
  gcRequired: true,
  gcPending: false,
  gcAmount: 660 as number | null | undefined,
};

describe("dashboard financial loading status", () => {
  it("does not report an error when movement completes before profit", () => {
    expect(getDashboardFinancialStatus({ ...base, profitLoading: true, hasProfitData: false }))
      .toEqual({ incomeStatus: "loading", netPositionStatus: "loading" });
  });

  it("shows income while the required movement is loading", () => {
    expect(getDashboardFinancialStatus({ ...base, gcPending: true, gcAmount: undefined }))
      .toEqual({ incomeStatus: "ready", netPositionStatus: "loading" });
  });

  it("accepts zero and signed movement amounts", () => {
    for (const gcAmount of [0, -660, 660]) {
      expect(getDashboardFinancialStatus({ ...base, gcAmount }))
        .toEqual({ incomeStatus: "ready", netPositionStatus: "ready" });
    }
  });

  it("never presents an incomplete adjusted net position as final", () => {
    for (const gcAmount of [undefined, null, NaN, Infinity]) {
      expect(getDashboardFinancialStatus({ ...base, gcAmount }))
        .toEqual({ incomeStatus: "ready", netPositionStatus: "unavailable" });
    }
  });

  it("does not let a pending movement hide a failed profit request", () => {
    expect(getDashboardFinancialStatus({ ...base, profitError: true, hasProfitData: false, gcPending: true }))
      .toEqual({ incomeStatus: "unavailable", netPositionStatus: "unavailable" });
  });

  it("does not require a GC movement in other companies or modes", () => {
    expect(getDashboardFinancialStatus({ ...base, gcRequired: false, gcPending: true, gcAmount: undefined }))
      .toEqual({ incomeStatus: "ready", netPositionStatus: "ready" });
  });
});
