import { beforeEach, describe, expect, it } from "vitest";
import { prepareSelectedSingleCaptures } from "@/lib/offline/prepareSelectedSingleCaptures";
import {
  offlineReadHeaders,
  verifiedOfflineWorkspace,
  type OfflinePreparationWorld,
} from "./offline/offlinePreparationWorld";

const actor = { companyId: 7, userId: "actor-a" };
let world: OfflinePreparationWorld;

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
  beforeEach(async () => {
    world = await verifiedOfflineWorkspace(actor, {
      ledgerMonthly: { accountId: 12, year: 2026 },
      ledgerPeriod: { accountId: 12, year: 2026, month: 12 },
      posDaybook: { locationId: 61, date: "2026-12-11" },
    });
    world.transport.mockImplementation(
      async (url) =>
        new Response(JSON.stringify(responseFor(String(url))), { status: 200, headers: offlineReadHeaders(actor) })
    );
  });

  it("publishes only minimized exact normal-route variants", async () => {
    await expect(prepareSelectedSingleCaptures(actor)).resolves.toEqual({
      state: "complete",
      ready: ["ledgerMonthly", "ledgerPeriod", "posDaybook"],
    });
    expect(world.transport.mock.calls.map(([url]) => url)).toEqual([
      "/api/offline-reports/ledger-monthly-summary/12?startDate=2026-01-01&endDate=2026-12-31",
      "/api/offline-reports/ledger-period-summary/12/2026/12?startDate=2026-12-01&endDate=2026-12-31",
      "/api/offline-reports/pos-daybook?date=2026-12-11&locationId=61",
    ]);
    const monthly = await world.page(
      "/api/reports/ledger-monthly-summary/12?startDate=2026-01-01&endDate=2026-12-31",
      "/ledger-monthly/12"
    );
    const period = await world.page(
      "/api/reports/ledger-vouchers/12/2026/12?startDate=2026-12-01&endDate=2026-12-31",
      "/ledger-vouchers/12/2026/12"
    );
    // The POS Daybook rows are published under the normal voucher route of that page.
    const daybook = await world.page(
      "/api/vouchers?startDate=2026-12-11&endDate=2026-12-11&locationId=61",
      "/pos-daybook"
    );
    expect(monthly).toMatchObject({ account: { id: 12 }, grandTotal: { closingBalance: -22 } });
    expect(period).toMatchObject({ closingBalance: -15 });
    expect(period).not.toHaveProperty("vouchers");
    expect(daybook).toEqual([expect.objectContaining({ voucherType: "Sales", locationId: 61 })]);
    if (!Array.isArray(daybook)) throw new Error("the POS Daybook page is not a row list");
    expect(daybook[0]).not.toHaveProperty("id");
    expect(world.publications()).toBe(3);
  });

  it("rejects a mismatched POS location before publication", async () => {
    world.transport.mockImplementation(async (url) => {
      const body = responseFor(String(url));
      if (String(url).includes("pos-daybook")) (body as { scope: { locationId: number } }).scope.locationId = 62;
      return new Response(JSON.stringify(body), { status: 200, headers: offlineReadHeaders(actor) });
    });
    await expect(prepareSelectedSingleCaptures(actor)).rejects.toThrow("OFFLINE_POS_DAYBOOK_CAPTURE_INVALID");
    expect(world.publications()).toBe(2);
    expect(
      await world.page("/api/vouchers?startDate=2026-12-11&endDate=2026-12-11&locationId=61", "/pos-daybook")
    ).toBeNull();
  });
});
