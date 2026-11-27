import { pool } from "../db";

/** Company-wide current inventory at its stored weighted-average cost, not the selling price. */
export async function readRetailCatalogOverview(companyId: number) {
  const [catalog, stock] = await Promise.all([
    pool.query<{ product_count: number; variant_count: number }>(
      `SELECT COUNT(DISTINCT p.id)::int AS product_count, COUNT(v.id)::int AS variant_count
         FROM retail_products p
         LEFT JOIN retail_product_variants v
           ON v.company_id = p.company_id AND v.product_id = p.id AND v.active = true
         WHERE p.company_id = $1 AND p.active = true`,
      [companyId]
    ),
    pool.query<{ location_id: number; units: string; value: string }>(
      `SELECT location_id, COALESCE(SUM(quantity), 0)::text AS units,
               COALESCE(SUM(quantity * average_cost), 0)::text AS value
         FROM retail_variant_inventory WHERE company_id = $1 GROUP BY location_id`,
      [companyId]
    ),
  ]);
  // Calculate the company totals in SQL so cost rounding is not repeated per location.
  const total = await pool.query<{ units: string; value: string }>(
    `SELECT COALESCE(SUM(quantity), 0)::text AS units,
             COALESCE(SUM(quantity * average_cost), 0)::text AS value
       FROM retail_variant_inventory WHERE company_id = $1`,
    [companyId]
  );
  return {
    productCount: Number(catalog.rows[0]?.product_count ?? 0),
    variantCount: Number(catalog.rows[0]?.variant_count ?? 0),
    stockUnits: Number(total.rows[0]?.units ?? 0),
    inventoryValue: Number(total.rows[0]?.value ?? 0),
    locations: stock.rows.map((row) => ({
      locationId: Number(row.location_id),
      stockUnits: Number(row.units),
      inventoryValue: Number(row.value),
    })),
  };
}
