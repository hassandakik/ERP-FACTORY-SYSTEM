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
  const offlinePageSnapshots = await import("@/lib/offline/offlinePageSnapshots");
  vi.spyOn(offlinePageSnapshots, "discardPageResponse").mockImplementation(vi.fn());
  vi.spyOn(offlinePageSnapshots, "pageReadContext").mockImplementation(vi.fn().mockImplementation(pageReadContext));
  vi.spyOn(offlinePageSnapshots, "readPageResponse").mockImplementation(vi.fn());
  vi.spyOn(offlinePageSnapshots, "savePageResponsesAtomically").mockImplementation(publish);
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
        stockQueryPage: null,
        offloadSearch: null,
        locationStockMovements: null,
        ledgerMonthly: { accountId: 12, year: 2026 },
        ledgerPeriod: { accountId: 12, year: 2026, month: 12 },
        posDaybook: { locationId: 61, date: "2026-12-11" },
      },
    }))
  );
});

import { prepareSelectedSingleCaptures } from "@/lib/offline/prepareSelectedSingleCaptures";

const months = Array.from({ length: 12 }, (_, index) => ({
  month: index + 1,
  monthName: new Date(2026, index, 1).toLocaleString("en", { month: "long" }),
  debit: index + 1,
  credit: index,
  closingBalance: -10 - index,
}));

function responseFor(url: string) {
  if (url.includes("ledger-monthly"))
    return {
      basisVersion: "offline-ledger-monthly-v1",
      companyId: 7,
      capturedAt: "2026-12-11T10:00:00.000Z",
      complete: true,
      scope: { accountId: 12, startDate: "2026-01-01", endDate: "2026-12-31" },
      data: {
        account: { id: 12, code: "CASH", name: "Cash" },
        openingBalance: -10,
        months,
        grandTotal: { debit: 78, credit: 66, closingBalance: -22 },
        dateRange: { startDate: "2026-01-01", endDate: "2026-12-31" },
      },
    };
  if (url.includes("ledger-period"))
    return {
      basisVersion: "offline-ledger-period-v1",
      companyId: 7,
      capturedAt: "2026-12-11T10:00:00.000Z",
      complete: true,
      scope: { accountId: 12, year: 2026, month: 12, startDate: "2026-12-01", endDate: "2026-12-31" },
      data: {
        companyId: 7,
        account: { id: 12, code: "CASH", name: "Cash" },
        startDate: "2026-12-01",
        endDate: "2026-12-31",
        year: 2026,
        month: 12,
        monthName: "December",
        openingBalance: -10,
        totals: { debit: 20, credit: 15 },
        closingBalance: -15,
      },
    };
  return {
    basisVersion: "offline-pos-daybook-v1",
    companyId: 7,
    capturedAt: "2026-12-11T10:00:00.000Z",
    complete: true,
    scope: { date: "2026-12-11", locationId: 61 },
    rows: [
      {
        voucherType: "Sales",
        voucherDate: "2026-12-11",
        optional: false,
        totalAmount: "25",
        currency: "USD",
        nativeZmwTotal: null,
        locationId: 61,
        locationName: "Till",
        createdAt: "2026-12-11T08:00:00.000Z",
      },
    ],
  };
}

describe("Account and POS Daybook exact preparation", () => {
  beforeEach(() => {
    transport.mockReset();
    publish.mockReset();
    pageReadContext.mockClear();
    publish.mockResolvedValue(true);
    transport.mockImplementation(
      async (url: string) =>
        new Response(JSON.stringify(responseFor(url)), { status: 200, headers: { "Content-Type": "application/json" } })
    );
  });

  it("publishes only minimized exact normal-route variants", async () => {
    await expect(prepareSelectedSingleCaptures({ companyId: 7, userId: "actor-a" })).resolves.toEqual({
      state: "complete",
      ready: ["ledgerMonthly", "ledgerPeriod", "posDaybook"],
    });
    expect(transport.mock.calls.map(([url]) => url)).toEqual([
      "/api/offline-reports/ledger-monthly-summary/12?startDate=2026-01-01&endDate=2026-12-31",
      "/api/offline-reports/ledger-period-summary/12/2026/12?startDate=2026-12-01&endDate=2026-12-31",
      "/api/offline-reports/pos-daybook?date=2026-12-11&locationId=61",
    ]);
    expect(pageReadContext).toHaveBeenCalledWith(
      "/api/vouchers?startDate=2026-12-11&endDate=2026-12-11&locationId=61",
      expect.anything(),
      expect.anything(),
      "/pos-daybook"
    );
    const published = await Promise.all(
      publish.mock.calls.map(async ([rows]) => JSON.parse(await rows[0].response.text()))
    );
    expect(published[1]).not.toHaveProperty("vouchers");
    expect(published[2][0]).not.toHaveProperty("id");
  });

  it("rejects a mismatched POS location before publication", async () => {
    transport.mockImplementation(async (url: string) => {
      const body = responseFor(url);
      if (url.includes("pos-daybook")) (body as { scope: { locationId: number } }).scope.locationId = 62;
      return new Response(JSON.stringify(body), { status: 200, headers: { "Content-Type": "application/json" } });
    });
    await expect(prepareSelectedSingleCaptures({ companyId: 7, userId: "actor-a" })).rejects.toThrow(
      "OFFLINE_POS_DAYBOOK_CAPTURE_INVALID"
    );
    expect(publish).toHaveBeenCalledTimes(2);
  });
});

afterEach(() => {
  vi.restoreAllMocks();
});
