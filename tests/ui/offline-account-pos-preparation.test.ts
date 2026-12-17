import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { installPreparationHarness, jsonResponse, type PreparationHarness } from "./offlinePreparationHarness";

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

let harness: PreparationHarness;

describe("Account and POS Daybook exact preparation", () => {
  beforeEach(() => {
    harness = installPreparationHarness({
      ledgerMonthly: { accountId: 12, year: 2026 },
      ledgerPeriod: { accountId: 12, year: 2026, month: 12 },
      posDaybook: { locationId: 61, date: "2026-12-11" },
    });
    harness.transport.mockImplementation(async (url) => jsonResponse(responseFor(String(url))));
  });
  afterEach(() => vi.restoreAllMocks());

  it("publishes only minimized exact normal-route variants", async () => {
    await expect(prepareSelectedSingleCaptures({ companyId: 7, userId: "actor-a" })).resolves.toEqual({
      state: "complete",
      ready: ["ledgerMonthly", "ledgerPeriod", "posDaybook"],
    });
    expect(harness.transport.mock.calls.map(([url]) => url)).toEqual([
      "/api/offline-reports/ledger-monthly-summary/12?startDate=2026-01-01&endDate=2026-12-31",
      "/api/offline-reports/ledger-period-summary/12/2026/12?startDate=2026-12-01&endDate=2026-12-31",
      "/api/offline-reports/pos-daybook?date=2026-12-11&locationId=61",
    ]);
    expect(harness.pageReadContext).toHaveBeenCalledWith(
      "/api/vouchers?startDate=2026-12-11&endDate=2026-12-11&locationId=61",
      expect.anything(),
      expect.anything(),
      "/pos-daybook"
    );
    const published = await Promise.all(
      harness.publish.mock.calls.map(async ([rows]) => JSON.parse(await rows[0].response.text()))
    );
    expect(published[1]).not.toHaveProperty("vouchers");
    expect(published[2][0]).not.toHaveProperty("id");
  });

  it("rejects a mismatched POS location before publication", async () => {
    harness.transport.mockImplementation(async (url) => {
      const body = responseFor(String(url));
      if (String(url).includes("pos-daybook")) (body as { scope: { locationId: number } }).scope.locationId = 62;
      return jsonResponse(body);
    });
    await expect(prepareSelectedSingleCaptures({ companyId: 7, userId: "actor-a" })).rejects.toThrow(
      "OFFLINE_POS_DAYBOOK_CAPTURE_INVALID"
    );
    expect(harness.publish).toHaveBeenCalledTimes(2);
  });
});
