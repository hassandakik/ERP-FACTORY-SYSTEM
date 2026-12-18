import { describe, expect, it } from "vitest";
import {
  isOfflineLocationDirectoryRoute,
  parseSavedInventoryRows,
  parseSavedLocationDirectory,
} from "@/pages/location-inventory/savedLocationDirectory";

const read = {
  page: "/inventory",
  label: "/api/locations",
  variants: [],
  cachedAt: 10,
  expiresAt: 100,
  body: JSON.stringify([
    {
      id: 61,
      companyId: 7,
      code: "LUS-WH",
      name: "Lusaka Warehouse",
      city: "Lusaka",
      state: null,
      country: "ZM",
      supplierPartnerPayableDeductionPerQty: "2.00",
      whatsappGroupChatId: "private",
    },
  ]),
};

describe("saved Inventory by Location at its normal URL", () => {
  it("accepts only the directory route and projects non-sensitive location identity", () => {
    expect(isOfflineLocationDirectoryRoute("/inventory", "")).toBe(true);
    expect(isOfflineLocationDirectoryRoute("/inventory", "?tab=by-location")).toBe(true);
    expect(isOfflineLocationDirectoryRoute("/inventory", "tab=by-location")).toBe(true);
    expect(isOfflineLocationDirectoryRoute("/inventory", "?tab=on-the-way")).toBe(false);
    expect(isOfflineLocationDirectoryRoute("/inventory", "?tab=by-location&admin=1")).toBe(false);
    expect(isOfflineLocationDirectoryRoute("/inventory", "?locationId=61&page=2&pageSize=100")).toBe(true);
    expect(isOfflineLocationDirectoryRoute("/inventory", "?locationId=61&page=0&pageSize=100")).toBe(false);
    const row = parseSavedLocationDirectory(read, 20)?.locations[0];
    expect(row).toEqual({
      id: 61,
      code: "LUS-WH",
      name: "Lusaka Warehouse",
      city: "Lusaka",
      state: null,
      country: "ZM",
    });
    expect(row).not.toHaveProperty("companyId");
    expect(row).not.toHaveProperty("whatsappGroupChatId");
    expect(row).not.toHaveProperty("supplierPartnerPayableDeductionPerQty");
  });

  it("fails closed for alternate responses, variants, expiry, future capture, excess, and malformed rows", () => {
    expect(parseSavedLocationDirectory({ ...read, label: "/api/inventory/negative" }, 20)).toBeNull();
    expect(parseSavedLocationDirectory({ ...read, variants: [["x-mode", "admin"]] }, 20)).toBeNull();
    expect(parseSavedLocationDirectory({ ...read, cachedAt: 21 }, 20)).toBeNull();
    expect(parseSavedLocationDirectory(read, 100)).toBeNull();
    expect(parseSavedLocationDirectory({ ...read, body: JSON.stringify(new Array(1001).fill({})) }, 20)).toBeNull();
    expect(parseSavedLocationDirectory({ ...read, body: JSON.stringify([{ id: 1 }]) }, 20)).toBeNull();
  });

  it("projects a complete company inventory capture without cost, value, company, or totals", () => {
    const data = [
      {
        inventoryId: 71,
        companyId: 7,
        locationId: 61,
        locationName: "Lusaka Warehouse",
        stockItemId: 41,
        stockItemCode: "SYN-041",
        stockItemName: "Synthetic cloth",
        stockItemUom: "kg",
        quantity: "12.500",
        averageRate: "9.00",
        totalValue: "112.50",
        stockGroupName: "Cloth",
        categoryName: null,
      },
    ];
    const inventory = { ...read, label: "/api/inventory", body: JSON.stringify({ total: 1, data }) };
    const row = parseSavedInventoryRows(inventory, 20)?.rows[0];
    expect(row).toMatchObject({ locationName: "Lusaka Warehouse", stockItemCode: "SYN-041", quantity: "12.500" });
    expect(row).not.toHaveProperty("averageRate");
    expect(row).not.toHaveProperty("totalValue");
    expect(row).not.toHaveProperty("companyId");
    expect(parseSavedInventoryRows({ ...inventory, body: JSON.stringify({ total: 2, data }) }, 20)).toBeNull();
    expect(
      parseSavedInventoryRows(
        {
          ...inventory,
          label: "/api/inventory?locationId=61&page=2&pageSize=1",
          body: JSON.stringify({ page: 2, pageSize: 1, total: 2, totalPages: 2, data }),
        },
        20,
        true
      )
    ).toMatchObject({ page: 2, totalPages: 2 });
  });
});
