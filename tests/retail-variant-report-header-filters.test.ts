/**
 * Retail Stock by Variant / Sales by Variant header rules against a real,
 * migrated PostgreSQL: rules, sorts and facets run before the report's row cap,
 * dates use the browser's zone, and money is never a rule field.
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { pool } from "../server/db";
import {
  getRetailStockReport,
  getRetailStockReportFacet,
  getRetailVariantSalesReport,
  getRetailVariantSalesReportFacet,
} from "../server/services/retail/retailVariantReports";
import { retailSalesReportContract, retailStockReportContract } from "@shared/retailVariantReportHeaders";

const hasDatabase = Boolean(process.env.DATABASE_URL);
const tag = `RVH${Date.now().toString(36).toUpperCase()}`;
let companyId = 0;
let locationId = 0;
let userId = "";
const variants: Record<string, number> = {};

async function one(text: string, values: unknown[]): Promise<number> {
  const { rows } = await pool.query(text, values);
  return rows[0].id;
}

async function variant(productId: number, color: string, quantity: number) {
  const id = await one(
    `INSERT INTO retail_product_variants (company_id, product_id, color, size, barcode, cost)
     VALUES ($1, $2, $3, 'M', $4, 7) RETURNING id`,
    [companyId, productId, color, `${tag}-${color}`]
  );
  await pool.query(
    `INSERT INTO retail_variant_inventory (company_id, location_id, variant_id, quantity) VALUES ($1, $2, $3, $4)`,
    [companyId, locationId, id, quantity]
  );
  variants[color] = id;
}

describe.skipIf(!hasDatabase)("Retail variant report header rules on PostgreSQL", () => {
  beforeAll(async () => {
    const user = await pool.query(`INSERT INTO users (username, password) VALUES ($1, 'x') RETURNING id`, [tag]);
    userId = user.rows[0].id;
    companyId = await one(`INSERT INTO companies (code, name) VALUES ($1, $2) RETURNING id`, [tag, tag]);
    locationId = await one(`INSERT INTO locations (company_id, code, name) VALUES ($1, $2, 'Shop') RETURNING id`, [
      companyId,
      `${tag}-L`,
    ]);
    const productId = await one(
      `INSERT INTO retail_products (company_id, code, name) VALUES ($1, $2, 'Tee') RETURNING id`,
      [companyId, `${tag}-P`]
    );
    await variant(productId, "Black", 5);
    await variant(productId, "Blue", 2.5);
    await variant(productId, "Red", 9);
    // 23:30 UTC on 1 March is 2 March in Beirut.
    await pool.query(
      `INSERT INTO retail_stock_movements
         (company_id, location_id, variant_id, movement_type, event_key, quantity_before, quantity_delta, quantity_after, created_by, created_at)
       VALUES ($1, $2, $3, 'sale', $4, 6, -1, 5, $5, '2026-03-01 23:30:00')`,
      [companyId, locationId, variants.Black, `${tag}-sale`, userId]
    );
    const saleId = await one(
      `INSERT INTO retail_pos_sales (company_id, location_id, created_by, idempotency_key, status, created_at)
       VALUES ($1, $2, $3, $4, 'completed', NOW() - INTERVAL '1 day') RETURNING id`,
      [companyId, locationId, userId, `${tag}-pos`]
    );
    for (const [color, quantity, price] of [
      ["Black", 3, 10],
      ["Blue", 1, 50],
      ["Red", 4, 5],
    ] as const) {
      await pool.query(
        `INSERT INTO retail_pos_sale_items (company_id, sale_id, variant_id, quantity, unit_price) VALUES ($1, $2, $3, $4, $5)`,
        [companyId, saleId, variants[color], quantity, price]
      );
    }
  });

  afterAll(async () => {
    const tables = [
      "retail_pos_sale_items",
      "retail_pos_sales",
      "retail_stock_movements",
      "retail_variant_inventory",
      "retail_product_variants",
      "retail_products",
      "locations",
    ];
    for (const table of tables) await pool.query(`DELETE FROM ${table} WHERE company_id = $1`, [companyId]);
    await pool.query(`DELETE FROM companies WHERE id = $1`, [companyId]);
    await pool.query(`DELETE FROM users WHERE id = $1`, [userId]);
  });

  it("filters stock rows before the cap", async () => {
    const capped = await getRetailStockReport({ companyId, limit: 1 });
    expect(capped.map((row) => row.color)).toEqual(["Black"]);
    const ruled = await getRetailStockReport(
      { companyId, limit: 1 },
      { headers: { filters: { color: { mode: "include", values: ["Red"] } } } }
    );
    expect(ruled.map((row) => row.color)).toEqual(["Red"]);
    const fractional = await getRetailStockReport(
      { companyId },
      { headers: { filters: {}, conditions: { quantity: { operator: "lt", value: "3" } } } }
    );
    expect(fractional.map((row) => row.color)).toEqual(["Blue"]);
  });

  it("compares the last sale as a calendar day in the browser's zone", async () => {
    const headers = { filters: {}, conditions: { lastSale: { operator: "equals" as const, value: "2026-03-02" } } };
    expect(await getRetailStockReport({ companyId }, { headers, timeZone: "UTC" })).toEqual([]);
    const beirut = await getRetailStockReport({ companyId }, { headers, timeZone: "Asia/Beirut" });
    expect(beirut.map((row) => row.color)).toEqual(["Black"]);
  });

  it("sorts by a header before the cap and lists facets over the uncapped report", async () => {
    const sorted = await getRetailStockReport(
      { companyId, limit: 2 },
      { headers: { filters: {}, sort: { field: "quantity", direction: "desc" } } }
    );
    expect(sorted.map((row) => row.color)).toEqual(["Red", "Black"]);
    const facet = await getRetailStockReportFacet(
      { companyId, limit: 1 },
      {
        headers: { filters: { color: { mode: "include", values: ["Red"] } } },
        facet: { field: "color", search: "", offset: 0 },
      }
    );
    expect(facet).toEqual({ values: ["Black", "Blue", "Red"], nextOffset: null });
    const quantities = await getRetailStockReportFacet(
      { companyId },
      { facet: { field: "quantity", search: "", offset: 0 } }
    );
    expect(quantities.values).toEqual(expect.arrayContaining(["2.5", "5", "9"]));
  });

  it("filters sales rows by quantities before the cap and keeps revenue order", async () => {
    const all = await getRetailVariantSalesReport({ companyId });
    expect(all.map((row) => row.color)).toEqual(["Blue", "Black", "Red"]);
    const ruled = await getRetailVariantSalesReport(
      { companyId, limit: 1 },
      { headers: { filters: {}, conditions: { sold: { operator: "gte", value: "3" } } } }
    );
    expect(ruled.map((row) => row.color)).toEqual(["Black"]);
    const facet = await getRetailVariantSalesReportFacet(
      { companyId, limit: 1 },
      { facet: { field: "net", search: "", offset: 0 } }
    );
    expect(facet.values).toEqual(expect.arrayContaining(["1", "3", "4"]));
  });
});

describe("Retail variant report header contracts", () => {
  it("never offer money as a rule field", () => {
    for (const field of ["cost", "sellingPrice", "stockValue"])
      expect(retailStockReportContract.isField(field)).toBe(false);
    for (const field of ["netRevenue", "netCost", "profit"])
      expect(retailSalesReportContract.isField(field)).toBe(false);
    expect(
      retailSalesReportContract.parse(JSON.stringify({ filters: { profit: { mode: "include", values: ["1"] } } }))
    ).toBeNull();
  });
});
