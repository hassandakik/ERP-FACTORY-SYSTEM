import { describe, expect, it } from "vitest";
import { isOfflineStockQueryRoute, parseSavedStockQuery } from "@/pages/stock-query/savedStockQuery";

const sample = {
  page: 2,
  pageSize: 100,
  total: 175,
  totalPages: 2,
  data: [{ id: 8, code: "C8", name: "Saved test stock", active: true }],
};
const read = (overrides = {}) => ({
  page: "/stock",
  label: "/api/stock-query/directory?page=2&pageSize=100&search=saved",
  body: JSON.stringify(sample),
  cachedAt: 1,
  expiresAt: 300,
  ...overrides,
});

describe("ERP Stock Query offline cold start", () => {
  it("recognizes only the stock query route, not other stock tabs or item details", () => {
    expect(isOfflineStockQueryRoute("/stock", "?tab=query")).toBe(true);
    expect(isOfflineStockQueryRoute("/stock-query", "")).toBe(true);
    expect(isOfflineStockQueryRoute("/stock", "?tab=items")).toBe(false);
    expect(isOfflineStockQueryRoute("/stock-query/8", "")).toBe(false);
  });

  it("keeps exact saved pagination and filter identity", () => {
    expect(parseSavedStockQuery(read(), 100)).toMatchObject({
      page: 2,
      total: 175,
      search: "saved",
      items: sample.data,
    });
  });

  it("rejects expired, unrelated, mismatched and malformed snapshots", () => {
    expect(parseSavedStockQuery(read(), 300)).toBeNull();
    expect(parseSavedStockQuery(read({ page: "/factory/stock-query" }), 100)).toBeNull();
    expect(parseSavedStockQuery(read({ label: "/api/stock-items/light" }), 100)).toBeNull();
    expect(parseSavedStockQuery(read({ body: JSON.stringify({ ...sample, page: 1 }) }), 100)).toBeNull();
    expect(parseSavedStockQuery(read({ body: JSON.stringify({ ...sample, data: [{ id: 1 }] }) }), 100)).toBeNull();
  });
});
