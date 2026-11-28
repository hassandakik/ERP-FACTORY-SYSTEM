import { describe, expect, it } from "vitest";
import { withFactoryWorld } from "./helpers/rolledBackFactoryApp";
import { otherCompany } from "./helpers/voucherReadFixture";

describe("Retail inventory workspace", () => {
  it("combines search and stock filters on the same variant, sorts pages and reports cost totals", () =>
    withFactoryWorld(async (w) => {
      await w.q("UPDATE companies SET company_type = 'retail' WHERE id = $1", [w.companyId]);
      const create = (name: string, key: string, variants: Array<Record<string, unknown>>, extra = {}) =>
        w.agent.post("/api/retail/quick-add").send({
          idempotencyKey: w.tag + "-" + key,
          name,
          category: "Shirts",
          locationId: w.locationId,
          variants,
          ...extra,
        });
      const shirt = await create("Alpha Shirt", "A", [
        { color: "Red", size: "S", sellingPrice: 30, cost: 8, quantity: 2, sku: "RED-123" },
        { color: "Blue", size: "L", sellingPrice: 30, cost: 9, quantity: 3, sku: "BLUE-456" },
      ]);
      expect(shirt.status, shirt.text).toBe(201);
      const second = await create("Zulu Shirt", "Z", [
        { color: "Black", size: "M", sellingPrice: 50, cost: 10, quantity: 1 },
      ], { brandName: "Test Brand" });
      expect(second.status, second.text).toBe(201);
      const list = (query: Record<string, unknown>) => w.agent.get("/api/retail/products-page").query(query);
      const combined = await list({ search: "RED123", color: "red", size: "S", category: "shirts", locationId: w.locationId, stockStatus: "in", brandId: "none" });
      expect(combined.status, combined.text).toBe(200);
      expect(combined.body.total).toBe(1);
      expect(combined.body.items[0].id).toBe(shirt.body.productId);
      expect((await list({ search: "RED123", color: "blue", size: "L" })).body.total).toBe(0);
      expect((await list({ search: "%" })).body.total).toBe(0);
      const newest = await list({ sort: "newest", pageSize: 1 });
      expect(newest.body.total).toBe(2);
      expect(newest.body.items[0].id).toBe(second.body.productId);
      const named = await list({ sort: "name", pageSize: 1 });
      expect(named.body.items[0].id).toBe(shirt.body.productId);
      const other = await otherCompany(w);
      await w.q("INSERT INTO retail_products (company_id, code, name) VALUES ($1, $2, 'Foreign')", [other, w.tag + "-F"]);
      const response = await w.agent.get("/api/retail/catalog-facets").query({ overview: "1" });
      expect(response.status, response.text).toBe(200);
      expect(response.body.overview).toMatchObject({
        productCount: 2, variantCount: 3, stockUnits: 6, inventoryValue: 53,
      });
      expect(response.body.overview.locations).toContainEqual({
        locationId: w.locationId, stockUnits: 6, inventoryValue: 53,
      });
      const zero = await create("Empty Shirt", "EMPTY", [
        { color: "Green", size: "M", sellingPrice: 20, cost: 5, quantity: 0 },
      ]);
      expect(zero.status, zero.text).toBe(201);
      const inStock = await list({ stockStatus: "in", pageSize: 1 });
      expect(inStock.status, inStock.text).toBe(200);
      expect(inStock.body.total).toBe(2);
      expect(inStock.body.totalPages).toBe(2);
      const allStock = await list({ stockStatus: "all", pageSize: 1 });
      expect(allStock.status, allStock.text).toBe(200);
      expect(allStock.body.total).toBe(3);
      expect(allStock.body.totalPages).toBe(3);
      const emptyStock = await list({ stockStatus: "out" });
      expect(emptyStock.status, emptyStock.text).toBe(200);
      expect(emptyStock.body.total).toBe(1);
      expect(emptyStock.body.items[0].id).toBe(zero.body.productId);
    }));
});
