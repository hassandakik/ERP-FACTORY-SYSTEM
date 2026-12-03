import { describe, expect, it } from "vitest";
import { projectSalesReportItemToZmw } from "../client/src/pages/salesreportdetail/projectSalesReportItemToZmw";
import { groupItemsByStockItem, groupItemsByVoucher } from "../client/src/pages/salesreportdetail/useSalesReportDetailModelHelpers";
import type { SalesReportItem } from "../client/src/pages/salesreportdetail/types";

const sale: SalesReportItem = {
  id: 1, voucherId: 1, voucherNumber: "S-1", voucherDate: "2026-12-02",
  locationId: 1, locationName: "Lusaka", stockItemId: 1, stockItemCode: "A", stockItemName: "A",
  quantity: "1", actualSellingPrice: "96.150000", configuredSellingPrice: "100",
  costPrice: "50", totalSales: "96.15", totalCost: "50", totalConfiguredCost: 100,
  costProfit: "46.15", costProfitPercentage: 0, configuredProfit: -3.85, configuredProfitPercentage: 0,
  createdAt: "2026-12-02T10:00:00Z", voucherCurrency: "ZMW", voucherExchangeRate: "20.8",
  nativeZmwUnitPrice: "2000.00", nativeZmwLineTotal: "2000.00", nativeZmwVerified: true,
};

describe("Sales Details native ZMW display", () => {
  it("preserves posted native sales and locked comparisons when the current rate changes", () => {
    const row = projectSalesReportItemToZmw(sale, 21.5);
    expect(row).toMatchObject({
      actualSellingPrice: "2000.00", totalSales: "2000.00", totalCost: "1040.00",
      costProfit: "960.00", configuredSellingPrice: "2080.00",
      totalConfiguredCost: 2080, configuredProfit: -80,
    });
    expect(projectSalesReportItemToZmw(sale, 25)).toEqual(row);
    expect(sale.totalSales).toBe("96.15");
  });

  it("does not round a genuinely fractional native price to whole Kwacha", () => {
    const row = projectSalesReportItemToZmw({
      ...sale, nativeZmwUnitPrice: "1999.92", nativeZmwLineTotal: "1999.92",
    }, 21.5);
    expect(row.totalSales).toBe("1999.92");
    expect(row.configuredProfit).toBe(-80.08);
  });

  it("aggregates the corrected values consistently in both report views", () => {
    const rows = [
      projectSalesReportItemToZmw(sale, 21.5),
      projectSalesReportItemToZmw({ ...sale, id: 2, voucherId: 2,
        nativeZmwUnitPrice: "2001.25", nativeZmwLineTotal: "2001.25" }, 21.5),
    ];
    const [item] = groupItemsByStockItem(rows, false);
    const vouchers = groupItemsByVoucher(rows);
    expect(item.totalSales).toBe(4001.25);
    expect(item.costProfit).toBe(1921.25);
    expect(vouchers.reduce((sum, v) => sum + v.totalSales, 0)).toBe(item.totalSales);
  });

  it("translates actual USD sales at the current rate without using stale native metadata", () => {
    const row = projectSalesReportItemToZmw({ ...sale, voucherCurrency: "USD" }, 21.5);
    expect(row.totalSales).toBe("2067.23");
    expect(row.totalCost).toBe("1075.00");
  });
});
