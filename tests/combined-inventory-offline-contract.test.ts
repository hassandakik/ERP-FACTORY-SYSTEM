import { describe, expect, it } from "vitest";
import { combineInventoryQuantityRows } from "../server/services/reports/readCombinedInventorySnapshot";
import routeAccessManifest from "../config/route-access-manifest.json";

describe("atomic combined inventory projection", () => {
  it("keeps the normal Stock OTW page permission and excludes POS actors", () => {
    const rule = routeAccessManifest.routes.find(
      (entry) => entry.id === "GET /api/offline-reports/combined-inventory#1"
    );
    expect(rule?.permission).toEqual(["page_stock_otw"]);
    expect(rule?.roles).toEqual({ session: { deny: ["POS"] } });
    expect(rule?.companyScope).toBe("active-company");
  });
  it("deduplicates canonical item ids and keeps quantity sides explicit", () => {
    const rows = combineInventoryQuantityRows(
      [
        {
          stockItemId: 4,
          stockItemCode: "A",
          stockItemName: "Alpha",
          stockGroupId: 2,
          stockGroupName: "Group",
          quantity: "7",
        },
      ],
      [
        {
          stockItemId: 4,
          stockItemCode: "A",
          stockItemName: "Alpha",
          stockGroupId: 2,
          stockGroupName: "Group",
          quantity: "2",
        },
        {
          stockItemId: 4,
          stockItemCode: "A",
          stockItemName: "Alpha",
          stockGroupId: 2,
          stockGroupName: "Group",
          quantity: "3",
        },
      ]
    );
    expect(rows).toEqual([
      {
        stockItemId: 4,
        stockItemCode: "A",
        stockItemName: "Alpha",
        stockGroupId: 2,
        stockGroupName: "Group",
        inHandQty: 7,
        otwQty: 5,
        totalQty: 12,
      },
    ]);
  });

  it("does not fabricate financial totals or silently accept invalid quantities", () => {
    expect(
      combineInventoryQuantityRows(
        [],
        [
          {
            stockItemId: null,
            stockItemCode: "",
            stockItemName: "Legacy",
            stockGroupId: null,
            stockGroupName: "",
            quantity: "4",
          },
        ]
      )[0]
    ).not.toHaveProperty("combinedValue");
    expect(() =>
      combineInventoryQuantityRows(
        [],
        [
          {
            stockItemId: 1,
            stockItemCode: "A",
            stockItemName: "Alpha",
            stockGroupId: null,
            stockGroupName: "",
            quantity: "NaN",
          },
        ]
      )
    ).toThrow("INVALID_QUANTITY");
  });
});
