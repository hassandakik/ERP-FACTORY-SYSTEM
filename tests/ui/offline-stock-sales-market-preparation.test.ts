import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { installPreparationHarness, jsonResponse, type PreparationHarness } from "./offlinePreparationHarness";

import { prepareSelectedSingleCaptures } from "@/lib/offline/prepareSelectedSingleCaptures";

const metrics = {
  openingStockQty: 1,
  stockInQty: 2,
  stockOutQty: 1,
  closingStockQty: 2,
  closingStockValue: 20,
  totalSales: 15,
  costProfit: 5,
};
const stockSales = {
  generatedAt: "2026-12-11T00:00:00.000Z",
  rowCount: 1,
  summary: metrics,
  rows: [{ ...metrics, periodKey: "2026-11-01", periodStart: "2026-11-01", periodEnd: "2026-11-01" }],
};
const itemMarket = {
  rows: [
    {
      companyId: 7,
      code: "A",
      name: "Blue",
      stockGroupName: "Fabric",
      importedQty: 2,
      soldQty: 1,
      revenue: 15,
      profit: 5,
      marginPct: 33,
      marketStatus: "active",
    },
  ],
  companySummaries: [{ companyId: 7 }],
  summary: {},
};

let harness: PreparationHarness;

describe("Stock & Sales and Item Market preparation", () => {
  beforeEach(() => {
    harness = installPreparationHarness({
      stockInSales: {
        startDate: "2026-11-01",
        endDate: "2026-11-30",
        grouping: "daily",
        locationIds: [61],
        stockGroupIds: [12],
        search: "cotton",
      },
      itemMarket: { startDate: "2026-11-01", endDate: "2026-11-30", stockGroupNames: ["Fabric"], search: "blue" },
    });
  });
  afterEach(() => vi.restoreAllMocks());

  it("publishes exact active-company variants under their normal route keys", async () => {
    harness.transport.mockImplementation(async (url) =>
      jsonResponse(String(url).includes("item-market") ? itemMarket : stockSales)
    );

    await expect(prepareSelectedSingleCaptures({ companyId: 7, userId: "actor-a" })).resolves.toEqual({
      state: "complete",
      ready: ["stockInSales", "itemMarket"],
    });
    const stockUrl =
      "/api/reports/stock-in-sales?startDate=2026-11-01&endDate=2026-11-30&grouping=daily&profitFilter=all&locationIds=61&stockGroupIds=12&search=cotton";
    const marketUrl =
      "/api/reports/item-market-analysis?startDate=2026-11-01&endDate=2026-11-30&companyIds=7&search=blue&stockGroupNames=Fabric";
    expect(harness.pageReadContext).toHaveBeenCalledWith(
      stockUrl,
      expect.anything(),
      expect.anything(),
      "/stock-in-sales-report"
    );
    expect(harness.pageReadContext).toHaveBeenCalledWith(
      marketUrl,
      expect.anything(),
      expect.anything(),
      "/item-market-analysis"
    );
    expect(harness.publish).toHaveBeenCalledTimes(2);
  });

  it("rejects a response containing another company without publishing Item Market", async () => {
    harness.transport.mockImplementation(async (url) =>
      jsonResponse(
        String(url).includes("item-market")
          ? { ...itemMarket, rows: [{ ...itemMarket.rows[0], companyId: 8 }] }
          : stockSales
      )
    );

    await expect(prepareSelectedSingleCaptures({ companyId: 7, userId: "actor-a" })).rejects.toThrow(
      "OFFLINE_ITEM_MARKET_CAPTURE_INVALID"
    );
    expect(harness.publish).toHaveBeenCalledTimes(1);
  });
});
