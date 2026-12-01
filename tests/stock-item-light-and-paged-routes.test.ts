/**
 * Behaviour of the lightweight stock-item selector and the paged stock-item and
 * inventory reads, observed over HTTP inside a rolled-back company. Registration
 * order against the full stock routes is pinned by tests/route-manifest.test.ts.
 */
import { describe, expect, it } from "vitest";

import { withFactoryWorld, type FactoryWorld } from "./helpers/rolledBackFactoryApp";

async function item(world: FactoryWorld, code: string, companyId = world.companyId, deleted = false) {
  return world.one(
    `INSERT INTO stock_items (company_id, code, name, uom, opening_qty, opening_rate, selling_price, deleted_at)
     VALUES ($1, $2::text, $2::text, 'KG', 5, 3, 9, $3) RETURNING id`,
    [companyId, code, deleted ? new Date() : null]
  );
}

async function otherCompany(world: FactoryWorld) {
  return world.one(
    `INSERT INTO companies (code, name, company_type, base_currency)
     VALUES ($1::varchar, $1::text, 'erp', 'USD') RETURNING id`,
    [`SLO${world.tag}`.slice(0, 18)]
  );
}

describe("GET /api/stock-items/light", () => {
  it("returns only identity and classification fields for the company's live items", async () => {
    await withFactoryWorld(async (world) => {
      const live = await item(world, "LIGHT-A");
      await item(world, "LIGHT-DELETED", world.companyId, true);
      await item(world, "LIGHT-FOREIGN", await otherCompany(world));

      const res = await world.agent.get("/api/stock-items/light");
      expect(res.status, res.text).toBe(200);
      expect(res.headers["x-erp-payload-profile"]).toBe("stock-items-light-v1");
      expect(res.body.map((row: { id: number }) => row.id)).toEqual([live]);
      expect(Object.keys(res.body[0]).sort()).toEqual(
        ["active", "categoryId", "code", "gradeId", "id", "name", "stockGroupId", "uom"].sort()
      );

      const identity = await world.agent.get("/api/stock-items/light?profile=identity");
      expect(identity.status).toBe(200);
      expect(identity.body).toEqual([{ id: live, code: "LIGHT-A", name: "LIGHT-A", uom: "KG" }]);
    });
  });
});

describe("paged stock-item and inventory reads", () => {
  it("pages stock items, caps the page size at 250 and leaves unpaged requests to the full handler", async () => {
    await withFactoryWorld(async (world) => {
      for (const code of ["PG-1", "PG-2", "PG-3"]) await item(world, code);
      await item(world, "PG-DELETED", world.companyId, true);

      const first = await world.agent.get("/api/stock-items?page=1&pageSize=2");
      expect(first.status, first.text).toBe(200);
      expect(first.body).toMatchObject({ page: 1, pageSize: 2, total: 3, totalPages: 2 });
      expect(first.body.data.map((row: { code: string }) => row.code)).toEqual(["PG-1", "PG-2"]);

      const capped = await world.agent.get("/api/stock-items?page=1&pageSize=100000");
      expect(capped.body.pageSize).toBe(250);

      const unpaged = await world.agent.get("/api/stock-items");
      expect(unpaged.status).toBe(200);
      expect(unpaged.body).not.toHaveProperty("totalPages");
    });
  });

  it("pages inventory with a 5000-row ceiling and counts without the stock-group join", async () => {
    await withFactoryWorld(async (world) => {
      for (const code of ["INV-1", "INV-2"]) {
        const stockItemId = await item(world, code);
        await world.q(
          `INSERT INTO inventory (company_id, location_id, stock_item_id, quantity) VALUES ($1, $2, $3, 4)`,
          [world.companyId, world.locationId, stockItemId]
        );
      }

      const issued: string[] = [];
      const patched = world.client as unknown as { query: (...args: unknown[]) => unknown };
      const original = patched.query;
      patched.query = (text: unknown, ...rest: unknown[]) => {
        const sql = typeof text === "string" ? text : (text as { text?: string } | null)?.text;
        if (sql) issued.push(sql);
        return original.call(world.client, text, ...rest);
      };
      let res;
      try {
        res = await world.agent.get("/api/inventory?page=1&pageSize=999999");
      } finally {
        patched.query = original;
      }
      expect(res.status, res.text).toBe(200);
      expect(res.body).toMatchObject({ page: 1, pageSize: 5000, total: 2 });
      expect(res.body.data.map((row: { stockItemCode: string }) => row.stockItemCode)).toEqual(["INV-1", "INV-2"]);

      const count = issued.filter((sql) => /count\(\*\)/i.test(sql) && /from "inventory"/i.test(sql));
      expect(count).toHaveLength(1);
      expect(count[0]).not.toMatch(/stock_groups/);
    });
  });
});
