import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const { transport, publish, pageReadContext } = vi.hoisted(() => ({
  transport: vi.fn(),
  publish: vi.fn(),
  pageReadContext: vi.fn((url: string, _init: unknown, _company: unknown, page: string) => ({ url, page })),
}));

beforeEach(async () => {
  const companyCacheScope = await import("@/lib/companyCacheScope");
  vi.spyOn(companyCacheScope, "captureCompanyReadSnapshot").mockImplementation(
    vi.fn().mockImplementation(() => ({ companyId: 7, transitioning: false }))
  );
  const offlineBackgroundTransport = await import("@/lib/offline/offlineBackgroundTransport");
  vi.spyOn(offlineBackgroundTransport, "getOfflineBackgroundTransport").mockImplementation(
    vi.fn().mockImplementation(() => transport)
  );
  const offlinePreparationSelections = await import("@/lib/offline/offlinePreparationSelections");
  vi.spyOn(offlinePreparationSelections, "loadOfflinePreparationSelections").mockImplementation(
    vi.fn().mockImplementation(() => ({
      singleCapture: {
        containers: false,
        accounts: false,
        parties: false,
        posCustomers: false,
        priceListLocationId: null,
        combinedInventory: false,
        netPositionToDate: null,
        netProfitStartDate: null,
        netProfitEndDate: null,
        supplierProfit: null,
        salesComparison: null,
        salesSummary: null,
        openingStockLocationIds: null,
        transferHistory: null,
        stockInSales: {
          startDate: "2026-11-01",
          endDate: "2026-11-30",
          grouping: "daily",
          locationIds: [61],
          stockGroupIds: [12],
          search: "cotton",
        },
        itemMarket: { startDate: "2026-11-01", endDate: "2026-11-30", stockGroupNames: ["Fabric"], search: "blue" },
      },
    }))
  );
  const offlinePageSnapshots = await import("@/lib/offline/offlinePageSnapshots");
  vi.spyOn(offlinePageSnapshots, "discardPageResponse").mockImplementation(vi.fn());
  vi.spyOn(offlinePageSnapshots, "pageReadContext").mockImplementation(vi.fn().mockImplementation(pageReadContext));
  vi.spyOn(offlinePageSnapshots, "readPageResponse").mockImplementation(vi.fn());
  vi.spyOn(offlinePageSnapshots, "savePageResponsesAtomically").mockImplementation(publish);
});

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

describe("Stock & Sales and Item Market preparation", () => {
  beforeEach(() => {
    transport.mockReset();
    publish.mockReset();
    pageReadContext.mockClear();
    publish.mockResolvedValue(true);
  });

  it("publishes exact active-company variants under their normal route keys", async () => {
    transport.mockImplementation(
      async (url: string) =>
        new Response(JSON.stringify(url.includes("item-market") ? itemMarket : stockSales), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        })
    );

    await expect(prepareSelectedSingleCaptures({ companyId: 7, userId: "actor-a" })).resolves.toEqual({
      state: "complete",
      ready: ["stockInSales", "itemMarket"],
    });
    const stockUrl =
      "/api/reports/stock-in-sales?startDate=2026-11-01&endDate=2026-11-30&grouping=daily&profitFilter=all&locationIds=61&stockGroupIds=12&search=cotton";
    const marketUrl =
      "/api/reports/item-market-analysis?startDate=2026-11-01&endDate=2026-11-30&companyIds=7&search=blue&stockGroupNames=Fabric";
    expect(pageReadContext).toHaveBeenCalledWith(
      stockUrl,
      expect.anything(),
      expect.anything(),
      "/stock-in-sales-report"
    );
    expect(pageReadContext).toHaveBeenCalledWith(
      marketUrl,
      expect.anything(),
      expect.anything(),
      "/item-market-analysis"
    );
    expect(publish).toHaveBeenCalledTimes(2);
  });

  it("rejects a response containing another company without publishing Item Market", async () => {
    transport.mockImplementation(
      async (url: string) =>
        new Response(
          JSON.stringify(
            url.includes("item-market")
              ? { ...itemMarket, rows: [{ ...itemMarket.rows[0], companyId: 8 }] }
              : stockSales
          ),
          { status: 200, headers: { "Content-Type": "application/json" } }
        )
    );

    await expect(prepareSelectedSingleCaptures({ companyId: 7, userId: "actor-a" })).rejects.toThrow(
      "OFFLINE_ITEM_MARKET_CAPTURE_INVALID"
    );
    expect(publish).toHaveBeenCalledTimes(1);
  });
});

afterEach(() => {
  vi.restoreAllMocks();
});
