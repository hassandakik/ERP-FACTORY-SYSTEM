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
        stockInSales: null,
        itemMarket: null,
        stockQueryPage: { page: 2, pageSize: 100, search: "fabric" },
        offloadSearch: "blue",
        locationStockMovements: { locationId: 61, stockItemId: 41, year: 2026, month: 12 },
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

describe("exact stock preparation projections", () => {
  beforeEach(() => {
    transport.mockReset();
    publish.mockReset();
    pageReadContext.mockClear();
    publish.mockResolvedValue(true);
  });

  it("publishes minimized projection bodies under the three exact normal route keys", async () => {
    transport.mockImplementation(async (url: string) => {
      const common = { companyId: 7, capturedAt: "2026-12-11T00:00:00.000Z", complete: true };
      const body = url.includes("stock-query-page")
        ? {
            ...common,
            basisVersion: "offline-stock-query-page-v1",
            completePage: true,
            scope: { page: 2, pageSize: 100, search: "fabric" },
            data: [{ id: 41, code: "S41", name: "Fabric", active: true }],
            page: 2,
            pageSize: 100,
            total: 101,
            totalPages: 2,
          }
        : url.includes("offload-search")
          ? {
              ...common,
              basisVersion: "offline-offload-search-v1",
              query: "blue",
              rows: [
                {
                  itemName: "Blue",
                  quantity: "2",
                  rate: "3",
                  lineTotal: "6",
                  containerNumber: "C1",
                  offloadDate: "2026-12-01",
                },
              ],
            }
          : {
              ...common,
              basisVersion: "offline-location-stock-movements-v1",
              scope: { locationId: 61, stockItemId: 41, year: 2026, month: 12 },
              data: {
                stockItem: { id: 41, code: "S41", name: "Fabric", uom: "m" },
                location: { id: 61, code: "L1", name: "Main" },
                year: 2026,
                month: 12,
                monthName: "December",
                transactions: [],
                totals: { inwardQty: 0, outwardQty: 0, closingQty: 2 },
              },
            };
      return new Response(JSON.stringify(body), {
        status: 200,
        headers: { "Content-Type": "application/json", "X-ERP-Offline-Read-Scope": "7:actor-a" },
      });
    });

    await expect(prepareSelectedSingleCaptures({ companyId: 7, userId: "actor-a" })).resolves.toEqual({
      state: "complete",
      ready: ["stockQueryPage", "offloadSearch", "locationStockMovements"],
    });
    expect(transport.mock.calls.map(([url]) => url)).toEqual([
      "/api/offline-reports/stock-query-page?page=2&pageSize=100&search=fabric",
      "/api/offline-reports/offload-search?q=blue",
      "/api/offline-reports/location-stock-movements/61/stock-items/41/vouchers/2026/12",
    ]);
    expect(pageReadContext).toHaveBeenCalledWith(
      "/api/stock-query/directory?page=2&pageSize=100&search=fabric",
      expect.anything(),
      expect.anything(),
      "/stock"
    );
    expect(pageReadContext).toHaveBeenCalledWith(
      "/api/offload-item-search?q=blue",
      expect.anything(),
      expect.anything(),
      "/stock"
    );
    expect(pageReadContext).toHaveBeenCalledWith(
      "/api/locations/61/stock-items/41/vouchers/2026/12?startDate=2026-12-01&endDate=2026-12-31",
      expect.anything(),
      expect.anything(),
      "/locations/61/stock-items/41/vouchers/2026/12"
    );
    const bodies = await Promise.all(
      publish.mock.calls.map(async ([rows]) => JSON.parse(await rows[0].response.text()))
    );
    expect(bodies[0]).toEqual({
      data: [{ id: 41, code: "S41", name: "Fabric", active: true }],
      page: 2,
      pageSize: 100,
      total: 101,
      totalPages: 2,
    });
    expect(bodies[1][0]).not.toHaveProperty("supplierName");
    expect(bodies[2]).not.toHaveProperty("openingBalance");
  });

  it("fails closed before publication when the selected page scope does not match", async () => {
    transport.mockResolvedValue(
      new Response(
        JSON.stringify({
          basisVersion: "offline-stock-query-page-v1",
          companyId: 7,
          completePage: true,
          scope: { page: 1, pageSize: 100, search: "fabric" },
          data: [],
          page: 1,
          pageSize: 100,
          total: 0,
          totalPages: 0,
        }),
        { status: 200 }
      )
    );
    await expect(prepareSelectedSingleCaptures({ companyId: 7, userId: "actor-a" })).rejects.toThrow(
      "OFFLINE_STOCK_QUERY_PAGE_CAPTURE_INVALID"
    );
    expect(publish).not.toHaveBeenCalled();
  });
});

afterEach(() => {
  vi.restoreAllMocks();
});
