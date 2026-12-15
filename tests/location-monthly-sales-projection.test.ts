import { describe, expect, it } from "vitest";
import {
  locationMonthlyScopeKey,
  projectLocationMonthlySales,
  type MonthlyData,
} from "@/pages/location-monthly-summary/useLocationMonthlySummaryState";
import { stockMovementMonthlyValues } from "@shared/stockMovementMonthlyHeaders";
import { buildLocationMonthlyExportColumns } from "@/pages/location-monthly-summary/LocationMonthlySummary";

describe("location monthly sales projection", () => {
  it("keeps transfer cost in inventory outward valuation but never calls it selling price", () => {
    const raw: MonthlyData = {
      month: 3,
      monthName: "March",
      openingQty: 0,
      openingValue: 0,
      openingRate: 0,
      inwardQty: 0,
      inwardValue: 0,
      inwardRate: 0,
      outwardQty: 3,
      outwardValue: 145,
      outwardRate: 145 / 3,
      soldQty: 2,
      soldValue: 280,
      soldRate: 140,
      closingQty: 7,
      closingValue: 490,
      closingRate: 70,
    };

    const displayed = projectLocationMonthlySales(raw);
    expect(raw).toMatchObject({ outwardQty: 3, outwardValue: 145 });
    expect(displayed).toMatchObject({ outwardQty: 2, outwardValue: 280, outwardRate: 140 });
    expect(displayed).toMatchObject({ closingQty: 7, closingValue: 490, closingRate: 70 });
    expect(stockMovementMonthlyValues.outwardQty(displayed)).toBe("2");
    expect(stockMovementMonthlyValues.outwardRate(displayed)).toBe("140");
    expect(stockMovementMonthlyValues.outwardValue(displayed)).toBe("280");
    expect(stockMovementMonthlyValues.outwardRate(displayed)).not.toBe(String(145 / 3));

    const columns = buildLocationMonthlyExportColumns(false);
    const byHeader = new Map(columns.map((column) => [column.header, column]));
    expect(byHeader.get("Stock Out Sold Qty")?.value(displayed)).toBe(2);
    expect(byHeader.get("Stock Out Selling Price")?.value(displayed)).toBe(140);
    expect(byHeader.get("Stock Out Sales Value")?.value(displayed)).toBe(280);
  });

  it("changes the picker and header scope at every authorization/report boundary", () => {
    const base = {
      companyId: 1,
      role: "Admin",
      stockItemId: 9,
      locationId: 7,
      fromDate: "2026-01-01",
      toDate: "2026-12-31",
    };
    const key = locationMonthlyScopeKey(base);
    for (const changed of [
      { companyId: 2 },
      { role: "POS" },
      { stockItemId: 10 },
      { locationId: 8 },
      { fromDate: "2026-02-01" },
      { toDate: "2026-11-30" },
    ]) {
      expect(locationMonthlyScopeKey({ ...base, ...changed })).not.toBe(key);
    }
  });
});
