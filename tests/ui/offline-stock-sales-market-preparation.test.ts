import { beforeEach, describe, expect, it } from "vitest";
import { prepareSelectedSingleCaptures } from "@/lib/offline/prepareSelectedSingleCaptures";
import {
  offlineReadHeaders,
  verifiedOfflineWorkspace,
  type OfflinePreparationWorld,
} from "./offline/offlinePreparationWorld";

const actor = { companyId: 7, userId: "actor-a" };
let world: OfflinePreparationWorld;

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
  beforeEach(async () => {
    world = await verifiedOfflineWorkspace(actor, {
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

  it("publishes exact active-company variants under their normal route keys", async () => {
    world.transport.mockImplementation(
      async (url) =>
        new Response(JSON.stringify(String(url).includes("item-market") ? itemMarket : stockSales), {
          status: 200,
          headers: offlineReadHeaders(actor),
        })
    );

    await expect(prepareSelectedSingleCaptures(actor)).resolves.toEqual({
      state: "complete",
      ready: ["stockInSales", "itemMarket"],
    });
    const stockUrl =
      "/api/reports/stock-in-sales?startDate=2026-11-01&endDate=2026-11-30&grouping=daily&profitFilter=all&locationIds=61&stockGroupIds=12&search=cotton";
    const marketUrl =
      "/api/reports/item-market-analysis?startDate=2026-11-01&endDate=2026-11-30&companyIds=7&search=blue&stockGroupNames=Fabric";
    expect(await world.page(stockUrl, "/stock-in-sales-report")).toMatchObject({
      summary: metrics,
      rows: [{ periodKey: "2026-11-01" }],
    });
    expect(await world.page(marketUrl, "/item-market-analysis")).toMatchObject({ rows: [{ companyId: 7, code: "A" }] });
    expect(world.publications()).toBe(2);
  });

  it("rejects a response containing another company without publishing Item Market", async () => {
    world.transport.mockImplementation(
      async (url) =>
        new Response(
          JSON.stringify(
            String(url).includes("item-market")
              ? { ...itemMarket, rows: [{ ...itemMarket.rows[0], companyId: 8 }] }
              : stockSales
          ),
          { status: 200, headers: offlineReadHeaders(actor) }
        )
    );

    await expect(prepareSelectedSingleCaptures(actor)).rejects.toThrow("OFFLINE_ITEM_MARKET_CAPTURE_INVALID");
    expect(world.publications()).toBe(1);
    expect(
      await world.page(
        "/api/reports/item-market-analysis?startDate=2026-11-01&endDate=2026-11-30&companyIds=7&search=blue&stockGroupNames=Fabric",
        "/item-market-analysis"
      )
    ).toBeNull();
  });
});
