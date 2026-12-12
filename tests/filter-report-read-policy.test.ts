import { describe, expect, it } from "vitest";
import { canReadWholeCompanyReport, restrictReportLocation, reportFinancialFieldsAllowed, canReadCompleteRevision } from "../server/services/security/filterReportReadPolicy";

describe("Filter report authorization policy", () => {
  it("does not expand an assigned location into a company-wide statement", () => {
    expect(canReadWholeCompanyReport(null, false)).toBe(true);
    expect(canReadWholeCompanyReport(7, false)).toBe(false);
    expect(canReadWholeCompanyReport(null, true)).toBe(false);
  });
  it("applies the location assignment before report filtering", () => {
    expect(restrictReportLocation(7, undefined)).toEqual({ allowed: true, locationId: "7" });
    expect(restrictReportLocation(7, "7")).toEqual({ allowed: true, locationId: "7" });
    for (const request of ["8", "-1", "7abc", ["7","8"], "0", "9007199254740992"]) expect(restrictReportLocation(7, request)).toEqual({ allowed: false });
  });
  it("requires both feature permission and absence of a hidden-field restriction", () => {
    expect(reportFinancialFieldsAllowed(true, [], ["sales_profit_cost"])).toBe(true);
    expect(reportFinancialFieldsAllowed(false, [], ["sales_profit_cost"])).toBe(false);
    expect(reportFinancialFieldsAllowed(true, ["sales_profit_cost"], ["sales_profit_cost"])).toBe(false);
  });
  it("never slices immutable approval evidence or expands source scope", () => {
    const revision = { destinationLocationId: 9, sourceLocationId: 7, items: [{sourceLocationId: 7}, {sourceLocationId: 8}] };
    expect(canReadCompleteRevision(revision, new Set([7]))).toBe(false);
    expect(canReadCompleteRevision(revision, new Set([7,8]))).toBe(true);
    expect(canReadCompleteRevision(revision, new Set([9]))).toBe(true);
    expect(canReadCompleteRevision(revision, new Set([10]))).toBe(false);
    expect(canReadCompleteRevision({...revision, items:[{sourceLocationId:null}]}, new Set([7]))).toBe(true);
  });
});
