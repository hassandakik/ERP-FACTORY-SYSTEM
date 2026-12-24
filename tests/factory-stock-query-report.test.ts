/**
 * GET /api/factory/stock-query-report over HTTP in one rolled-back company:
 * in-stock bales grouped by product and location, finalized sales, and the
 * filter choices. Locations carry `active` so the page can hide archived ones.
 */
import { describe, expect, it } from "vitest";

import { withFactoryWorld, type FactoryWorld } from "./helpers/rolledBackFactoryApp";

let seq = 0;
async function stockedProduct(w: FactoryWorld, locationIds: number[]) {
  const productId = await w.one(
    `INSERT INTO factory_bale_products (company_id, code, article_code, name) VALUES ($1, $2, $2, 'Cotton Rags') RETURNING id`,
    [w.companyId, `${w.tag}P${++seq}`]
  );
  for (const locationId of locationIds) {
    await w.q(
      `INSERT INTO factory_bales (company_id, bale_code, reference_number, article_code, product_id, product_name,
         weight_kg, cost_per_kg, total_cost, status, erp_location_id)
       VALUES ($1, $2, $2, $3, $4, 'Cotton Rags', 20, 0.1, 2, 'IN_STOCK', $5)`,
      [w.companyId, `${w.tag}B${++seq}`, `${w.tag}P${seq}`, productId, locationId]
    );
  }
  return productId;
}

describe("Factory stock query report", () => {
  it("marks archived locations and filters stock by location", () =>
    withFactoryWorld(async (w) => {
      const archived = await w.one(
        `INSERT INTO locations (company_id, code, name, active) VALUES ($1, $2, 'Old Yard', false) RETURNING id`,
        [w.companyId, `${w.tag}OLD`]
      );
      const productId = await stockedProduct(w, [w.locationId, w.locationId, archived]);

      const all = await w.agent.get("/api/factory/stock-query-report");
      expect(all.status).toBe(200);
      expect(all.body.locations).toEqual([
        { id: archived, name: "Old Yard", active: false },
        { id: w.locationId, name: "Yard", active: true },
      ]);
      const product = all.body.products.find((p: { id: number }) => p.id === productId);
      expect(product).toMatchObject({ bales: 3, kg: 60 });
      expect(product.locations).toHaveLength(2);

      const yard = await w.agent.get(`/api/factory/stock-query-report?locationId=${w.locationId}`);
      expect(yard.body.products.find((p: { id: number }) => p.id === productId)).toMatchObject({ bales: 2, kg: 40 });
    }));

  it("refuses invalid filters", () =>
    withFactoryWorld(async (w) => {
      for (const query of ["from=2026-13-01", "from=2026-02-01&to=2026-01-01", "locationId=abc"]) {
        expect((await w.agent.get(`/api/factory/stock-query-report?${query}`)).status).toBe(400);
      }
    }));
});
