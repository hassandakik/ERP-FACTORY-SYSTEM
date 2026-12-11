import { describe, expect, it } from "vitest";
import { isOfflineStockItemsRoute, parseSavedStockItems } from "@/pages/stockitems/savedStockItems";

const payload = {
  page: 1,
  pageSize: 100,
  total: 1,
  totalPages: 1,
  data: [
    { id: 41, code: "SYN-041", name: "Synthetic cloth", uom: "kg", active: true, sellingPrice: "999.00", companyId: 7 },
  ],
};
const read = {
  page: "/stock",
  label: "/api/stock-items?page=1&pageSize=100",
  variants: [],
  cachedAt: 10,
  expiresAt: 100,
  body: JSON.stringify(payload),
};

describe("saved ERP Stock Items at its normal URL", () => {
  it("recognizes only the Stock hub items tab and projects the safe directory fields", () => {
    expect(isOfflineStockItemsRoute("/stock", "?tab=items")).toBe(true);
    expect(isOfflineStockItemsRoute("/stock", "?tab=query")).toBe(false);
    expect(parseSavedStockItems(read, 20)).toMatchObject({
      page: 1,
      total: 1,
      items: [{ id: 41, code: "SYN-041", name: "Synthetic cloth", uom: "kg", active: true }],
    });
    expect(parseSavedStockItems(read, 20)?.items[0]).not.toHaveProperty("sellingPrice");
    expect(parseSavedStockItems(read, 20)?.items[0]).not.toHaveProperty("companyId");
  });

  it("reports unsupported filters, pages, variants, malformed rows, and expired data as unavailable", () => {
    expect(parseSavedStockItems({ ...read, label: read.label + "&search=cloth" }, 20)).toBeNull();
    expect(parseSavedStockItems({ ...read, body: JSON.stringify({ ...payload, page: 2 }) }, 20)).toBeNull();
    expect(parseSavedStockItems({ ...read, variants: [["x-view", "rates"]] }, 20)).toBeNull();
    expect(parseSavedStockItems({ ...read, body: JSON.stringify({ ...payload, data: [{ id: 41 }] }) }, 20)).toBeNull();
    expect(parseSavedStockItems(read, 100)).toBeNull();
  });
});
