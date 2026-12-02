/**
 * Retail reporting over HTTP in a rolled-back Retail world: a POS sale keeps
 * the sale-time moving-average cost on its lines, so later cost changes never
 * move the dashboard's COGS or gross profit; the dashboard's business views
 * come from the movement ledger; the audit and readiness endpoints flag
 * corrupted stock; catalog pages are bounded; and cashiers (POS role) cannot
 * open any of the reports.
 */
import { describe, expect, it } from "vitest";
import { withFactoryWorld, type FactoryWorld } from "./helpers/rolledBackFactoryApp";

async function retailShop(w: FactoryWorld) {
  await w.q(`UPDATE companies SET company_type = 'retail' WHERE id = $1`, [w.companyId]);
  const brand = await w.one(
    `INSERT INTO retail_brands (company_id, name, normalized_name) VALUES ($1, 'North Star', 'north star') RETURNING id`,
    [w.companyId]
  );
  const product = await w.one(
    `INSERT INTO retail_products (company_id, code, name, category, brand_id)
     VALUES ($1, $2, 'Report Tee', 'Tops', $3) RETURNING id`,
    [w.companyId, `${w.tag}-TEE`, brand]
  );
  // The catalog cost (9) differs from the moving-average stock cost (4).
  const variant = await w.one(
    `INSERT INTO retail_product_variants (company_id, product_id, color, size, barcode, cost, selling_price)
     VALUES ($1, $2, 'Black', 'M', $3, 9, 10) RETURNING id`,
    [w.companyId, product, `${w.tag}-BC`]
  );
  await w.q(
    `INSERT INTO retail_variant_inventory (company_id, variant_id, location_id, quantity, average_cost)
     VALUES ($1, $2, $3, 5, 4)`,
    [w.companyId, variant, w.locationId]
  );
  return { product, variant };
}

/** Two units sold at 10 through the POS. */
async function sellTwo(w: FactoryWorld, variant: number) {
  const shift = await w.agent.post("/api/pos/shifts/open").send({ locationId: w.locationId, openingCash: 0 });
  expect(shift.status, shift.text).toBe(200);
  const sale = await w.agent.post("/api/pos/retail/sales").send({
    locationId: w.locationId,
    shiftId: shift.body.id,
    idempotencyKey: `${w.tag}-report-sale`,
    payments: [{ method: "cash", amount: 20, tenderedAmount: 20 }],
    items: [{ variantId: variant, quantity: 2 }],
  });
  expect(sale.status, sale.text).toBe(201);
  return sale;
}

const window = () => ({
  from: new Date(Date.now() - 60 * 60 * 1000).toISOString(),
  to: new Date(Date.now() + 60 * 1000).toISOString(),
});

describe("Retail reporting", () => {
  it("reports profit from sale-time cost snapshots and the movement ledger", () =>
    withFactoryWorld(async (w) => {
      const { product, variant } = await retailShop(w);
      const sale = await sellTwo(w, variant);
      const [line] = await w.q<{ unit_cost: string }>(
        `SELECT unit_cost FROM retail_pos_sale_items WHERE sale_id = $1`,
        [sale.body.sale.id]
      );
      expect(Number(line.unit_cost)).toBe(4);

      // Later cost changes do not reprice the posted sale.
      await w.q(`UPDATE retail_product_variants SET cost = 50 WHERE id = $1`, [variant]);
      await w.q(`UPDATE retail_variant_inventory SET average_cost = 30 WHERE variant_id = $1`, [variant]);

      const dashboard = await w.agent.get("/api/retail/reporting/dashboard").query(window());
      expect(dashboard.status, dashboard.text).toBe(200);
      const body = dashboard.body;
      expect(body.summary).toMatchObject({ revenue: 20, cogs: 8, gross_profit: 12, units_sold: 2, sale_lines: 1 });
      // Stock is valued at the current average cost: 3 left at 30.
      expect(body.summary).toMatchObject({ inventory_quantity: 3, inventory_value: 90 });
      const sold = { revenue: 20, quantity: 2 };
      const profit = { ...sold, cogs: 8, profit: 12 };
      expect(body.bestSellingProducts).toEqual([expect.objectContaining({ ...profit, product_id: product })]);
      expect(body.profitByProduct).toEqual(body.bestSellingProducts);
      expect(body.bestSellingBrands).toEqual([expect.objectContaining({ ...profit, name: "North Star" })]);
      expect(body.profitByBrand).toEqual(body.bestSellingBrands);
      expect(body.bestSellingSizes).toEqual([expect.objectContaining({ ...sold, name: "M" })]);
      expect(body.salesByLocation).toEqual([
        expect.objectContaining({ ...sold, profit: 12, location_id: w.locationId }),
      ]);
      expect([body.lowStock, body.outOfStock, body.slowMoving]).toEqual([[], [], []]);

      const audit = await w.agent.get("/api/retail/reporting/audit");
      expect(audit.status, audit.text).toBe(200);
      expect(audit.body.ready, JSON.stringify(audit.body.issues)).toBe(true);
    }));

  it("flags corrupted stock in the audit and refuses readiness", () =>
    withFactoryWorld(async (w) => {
      const { variant } = await retailShop(w);
      const sale = await sellTwo(w, variant);
      await w.q(`UPDATE retail_variant_inventory SET quantity = -3 WHERE variant_id = $1`, [variant]);
      // A sale line that lost its stock deduction.
      await w.q(
        `DELETE FROM retail_stock_movements
          WHERE company_id = $1 AND movement_type = 'sale' AND reference_id = $2::text`,
        [w.companyId, sale.body.sale.id]
      );

      const audit = await w.agent.get("/api/retail/reporting/audit");
      expect(audit.status).toBe(200);
      const severity = Object.fromEntries(
        audit.body.issues.map((issue: { code: string; severity: string }) => [issue.code, issue.severity])
      );
      expect(severity).toMatchObject({ negative_quantities: "warning", duplicate_pos_deductions: "error" });
      expect(audit.body.ready).toBe(false);

      const readiness = await w.agent.get("/api/retail/reporting/readiness");
      expect(readiness.status).toBe(409);
      expect(readiness.body).toMatchObject({ ready: false, checks: { posToStock: false } });
    }));

  it("bounds catalog pages and indexes the report scans", () =>
    withFactoryWorld(async (w) => {
      await retailShop(w);
      const page = await w.agent.get("/api/retail/products-page").query({ pageSize: 500 });
      expect(page.status, page.text).toBe(200);
      expect(page.body.pageSize).toBe(100);
      expect((await w.agent.get("/api/retail/products-page")).body.pageSize).toBe(60);
      // The report and catalog scans are indexed for large catalogs.
      const indexes = await w.q<{ indexname: string }>(
        `SELECT indexname FROM pg_indexes WHERE indexname = ANY($1::text[]) ORDER BY indexname`,
        [
          [
            "retail_pos_sales_company_location_created_idx",
            "retail_stock_movements_company_variant_location_created_idx",
          ],
        ]
      );
      expect(indexes.map((row) => row.indexname)).toEqual([
        "retail_pos_sales_company_location_created_idx",
        "retail_stock_movements_company_variant_location_created_idx",
      ]);
    }));

  it("keeps the reports away from cashiers", () =>
    withFactoryWorld(async (w) => {
      await retailShop(w);
      const cashier = await w.agentFor("POS");
      for (const path of ["dashboard", "audit", "readiness"]) {
        expect((await cashier.get(`/api/retail/reporting/${path}`)).status, path).toBe(403);
      }
    }));
});
