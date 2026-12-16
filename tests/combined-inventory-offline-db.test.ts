import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { db, pool } from "../server/db";
import {
  companies,
  containers,
  inventory,
  locations,
  poLineItems,
  purchaseOrders,
  stockGroups,
  stockItems,
  suppliers,
} from "@shared/schema";
import { readCombinedInventorySnapshot } from "../server/services/reports/readCombinedInventorySnapshot";

describe.runIf(!!process.env.DATABASE_URL)("Combined Inventory disposable database scope", () => {
  beforeAll(async () => {
    await db.insert(companies).values([
      { id: 701, code: "CI-A", name: "Combined A" },
      { id: 702, code: "CI-B", name: "Combined B" },
    ]);
    await db.insert(locations).values([
      { id: 711, companyId: 701, code: "CI-A-1", name: "A One" },
      { id: 712, companyId: 701, code: "CI-A-2", name: "A Two" },
      { id: 721, companyId: 702, code: "CI-B-1", name: "B One" },
    ]);
    await db.insert(stockGroups).values([
      { id: 731, companyId: 701, code: "CI-GA", name: "Group A" },
      { id: 732, companyId: 702, code: "CI-GB", name: "Group B" },
    ]);
    await db.insert(stockItems).values([
      { id: 741, companyId: 701, code: "CI-ITEM-A", name: "Alpha", stockGroupId: 731, uom: "EA" },
      { id: 742, companyId: 702, code: "CI-ITEM-B", name: "Private B", stockGroupId: 732, uom: "EA" },
    ]);
    await db.insert(inventory).values([
      { companyId: 701, locationId: 711, stockItemId: 741, quantity: "7", totalValue: "70" },
      { companyId: 701, locationId: 712, stockItemId: 741, quantity: "11", totalValue: "110" },
      { companyId: 702, locationId: 721, stockItemId: 742, quantity: "99", totalValue: "990" },
    ]);
    await db.insert(suppliers).values([
      { id: 751, companyId: 701, code: "CI-SUP-A", legalName: "Supplier A", email: "" },
      { id: 752, companyId: 702, code: "CI-SUP-B", legalName: "Supplier B", email: "" },
    ]);
    await db.insert(containers).values([
      {
        id: 761,
        companyId: 701,
        containerNumber: "CI-CONT-A",
        supplierId: 751,
        status: "OTW",
        importDate: "2026-12-01",
      },
      {
        id: 762,
        companyId: 702,
        containerNumber: "CI-CONT-B",
        supplierId: 752,
        status: "OTW",
        importDate: "2026-12-01",
      },
    ]);
    await db.insert(purchaseOrders).values([
      { id: 771, companyId: 701, poNumber: "CI-PO-A", containerId: 761, supplierId: 751 },
      { id: 772, companyId: 702, poNumber: "CI-PO-B", containerId: 762, supplierId: 752 },
    ]);
    await db.insert(poLineItems).values([
      { poId: 771, stockItemId: 741, itemName: "Alpha", quantity: "2", rate: "10", lineTotal: "20" },
      { poId: 771, stockItemId: 741, itemName: "Alpha", quantity: "3", rate: "10", lineTotal: "30" },
      { poId: 772, stockItemId: 742, itemName: "Private B", quantity: "50", rate: "10", lineTotal: "500" },
    ]);
  });

  afterAll(async () => {
    await pool.end();
  });

  it("returns one complete company and location scoped revision with deduplicated OTW", async () => {
    const result = await readCombinedInventorySnapshot({ companyId: 701, actorId: "actor-a", locationIds: [711] });
    expect(result.complete).toBe(true);
    expect(result.locationIds).toEqual([711]);
    expect(result.rows).toEqual([
      {
        stockItemId: 741,
        stockItemCode: "CI-ITEM-A",
        stockItemName: "Alpha",
        stockGroupId: 731,
        stockGroupName: "Group A",
        inHandQty: 7,
        otwQty: 5,
        totalQty: 12,
      },
    ]);
    expect(JSON.stringify(result)).not.toContain("Private B");
  });

  it("rejects an empty permitted-location scope", async () => {
    await expect(
      readCombinedInventorySnapshot({ companyId: 701, actorId: "actor-a", locationIds: [] })
    ).rejects.toThrow("SCOPE_REQUIRED");
  });
});
