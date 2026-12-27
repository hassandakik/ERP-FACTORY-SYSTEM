import { pool } from "../../db";

/** Company-wide current inventory at its stored weighted-average cost, not the selling price. */
export async function readRetailCatalogOverview(companyId: number) {
  // A single statement keeps the location subtotals and company total on the
  // same database snapshot, even while a POS sale or transfer is posting.
  const result = await pool.query<{
    product_count: number;
    variant_count: number;
    location_id: number | null;
    company_total: number;
    units: string;
    value: string;
  }>(
    `WITH catalog AS (
       SELECT COUNT(DISTINCT p.id)::int AS product_count, COUNT(v.id)::int AS variant_count
         FROM retail_products p
         LEFT JOIN retail_product_variants v
           ON v.company_id = p.company_id AND v.product_id = p.id AND v.active = true
        WHERE p.company_id = $1 AND p.active = true
     ), stock AS (
       SELECT location_id, GROUPING(location_id) AS company_total,
              COALESCE(SUM(quantity), 0)::text AS units,
              COALESCE(SUM(quantity * average_cost), 0)::text AS value
         FROM retail_variant_inventory WHERE company_id = $1
        GROUP BY GROUPING SETS ((location_id), ())
     )
     SELECT catalog.*, stock.* FROM catalog CROSS JOIN stock`,
    [companyId]
  );
  const total = result.rows.find((row) => row.company_total === 1);
  return {
    productCount: Number(total?.product_count ?? 0),
    variantCount: Number(total?.variant_count ?? 0),
    stockUnits: Number(total?.units ?? 0),
    inventoryValue: Number(total?.value ?? 0),
    locations: result.rows
      .filter((row) => row.company_total === 0 && row.location_id !== null)
      .map((row) => ({
        locationId: Number(row.location_id),
        stockUnits: Number(row.units),
        inventoryValue: Number(row.value),
      })),
  };
}
