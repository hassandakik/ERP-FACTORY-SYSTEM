import { describe, expect, it } from "vitest";
import { getProductionTotals } from "../client/src/pages/factory/dailyproductionreport/productionTotals";
import type { ReportData } from "../client/src/pages/factory/dailyproductionreport/types";

function report(
  regularBales: number,
  regularWeightKg: number,
  wipers: number,
  garbage: number,
  wasteWeightKg: number
): Pick<ReportData, "production" | "wipersGarbage"> {
  return {
    production: {
      totalBales: regularBales,
      totalWeightKg: regularWeightKg,
      totalValue: 0,
      byProduct: [],
      byCategory: [],
    },
    wipersGarbage: {
      totalWipersQty: wipers,
      totalWipersKg: 0,
      totalGarbageQty: garbage,
      totalGarbageKg: 0,
      totalWeightKg: wasteWeightKg,
      totalValue: 0,
      rows: [],
      products: [],
    },
  };
}

describe("Overview combined physical production totals", () => {
  it("reconciles November 24: 300 regular + 7 wipers + 3 garbage = 310", () => {
    expect(getProductionTotals(report(300, 11613, 7, 3, 3344))).toEqual({
      regularBales: 300,
      regularWeightKg: 11613,
      wasteBales: 10,
      wasteWeightKg: 3344,
      totalBales: 310,
      totalWeightKg: 14957,
    });
  });

  it("includes garbage even with no regular bales or wipers", () => {
    expect(getProductionTotals(report(0, 0, 0, 3, 2062))).toMatchObject({
      totalBales: 3,
      totalWeightKg: 2062,
    });
  });

  it("handles regular-only, wiper-only and empty periods without double counting", () => {
    expect(getProductionTotals(report(12, 480, 0, 0, 0))).toMatchObject({ totalBales: 12, totalWeightKg: 480 });
    expect(getProductionTotals(report(0, 0, 7, 0, 1282))).toMatchObject({ totalBales: 7, totalWeightKg: 1282 });
    expect(getProductionTotals(undefined)).toMatchObject({ totalBales: 0, totalWeightKg: 0 });
  });
});
