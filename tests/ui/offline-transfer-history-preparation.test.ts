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
        transferHistory: { startDate: "2026-12-02", endDate: "2026-12-09" },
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

const row = {
  transferId: 8,
  voucherId: 9,
  voucherNumber: "ST-9",
  voucherDate: "2026-12-04",
  notes: "private note",
  inventoryApplied: true,
  sourceLocationName: "A",
  destinationLocationName: "B",
  itemCount: 1,
  totalAmount: 999,
  stockItemNames: ["Fabric"],
  createdAt: "2026-12-04T10:00:00.000Z",
};

describe("Stock Transfer History preparation", () => {
  beforeEach(() => {
    transport.mockReset();
    publish.mockReset();
    pageReadContext.mockClear();
    publish.mockResolvedValue(true);
  });

  it("publishes only the exact selected range under the normal route key", async () => {
    transport.mockResolvedValue(
      new Response(JSON.stringify([row]), {
        status: 200,
        headers: { "Content-Type": "application/json", "X-ERP-Offline-Read-Scope": "7:actor-a" },
      })
    );

    await expect(prepareSelectedSingleCaptures({ companyId: 7, userId: "actor-a" })).resolves.toEqual({
      state: "complete",
      ready: ["transferHistory"],
    });
    const url = "/api/stock-transfers/list?startDate=2026-12-02&endDate=2026-12-09";
    expect(transport).toHaveBeenCalledWith(url, expect.objectContaining({ credentials: "include", cache: "no-store" }));
    expect(pageReadContext).toHaveBeenCalledWith(
      url,
      expect.anything(),
      expect.anything(),
      "/sales-tools?tab=transfers"
    );
    expect(publish).toHaveBeenCalledTimes(1);
  });

  it("rejects an oversized response without publishing partial history", async () => {
    transport.mockResolvedValue(
      new Response(JSON.stringify(Array.from({ length: 5_001 }, () => row)), {
        status: 200,
        headers: { "Content-Type": "application/json", "X-ERP-Offline-Read-Scope": "7:actor-a" },
      })
    );

    await expect(prepareSelectedSingleCaptures({ companyId: 7, userId: "actor-a" })).rejects.toThrow(
      "OFFLINE_TRANSFERHISTORY_CAPTURE_INVALID"
    );
    expect(publish).not.toHaveBeenCalled();
  });
});

afterEach(() => {
  vi.restoreAllMocks();
});
