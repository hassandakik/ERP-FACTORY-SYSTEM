// Extracted from ./retailVariantReports.ts
import { sql, type SQL } from "drizzle-orm";

/** Filters shared by the exact-variant stock and sales reports. */
export interface RetailVariantReportFilters {
  companyId: number;
  brandId?: number;
  search?: string;
  color?: string;
  size?: string;
  locationId?: number;
  status?: "all" | "in" | "low" | "out" | "slow";
  slowMovingDays?: number;
  from?: Date;
  to?: Date;
  limit?: number;
}

export function variantWhere(filters: RetailVariantReportFilters, includeArchived = false): SQL {
  const where = [sql`v.company_id = ${filters.companyId}`];
  if (!includeArchived) where.push(sql`v.active AND p.active`);
  if (filters.brandId) where.push(sql`p.brand_id = ${filters.brandId}`);
  if (filters.color) where.push(sql`LOWER(v.color) = LOWER(${filters.color})`);
  if (filters.size) where.push(sql`LOWER(v.size) = LOWER(${filters.size})`);
  if (filters.search) {
    const word = "%" + filters.search.trim().toLowerCase() + "%";
    where.push(
      sql`LOWER(CONCAT_WS(' ', p.name, p.code, COALESCE(b.name, ''), v.color, v.size, v.barcode, COALESCE(v.sku, ''))) LIKE ${word}`
    );
  }
  return sql.join(where, sql` AND `);
}

export function salesReportSql(filters: RetailVariantReportFilters): SQL {
  const from = (filters.from ?? new Date(Date.now() - 30 * 86400000)).toISOString();
  const to = (filters.to ?? new Date()).toISOString();
  const locationClause = filters.locationId ? sql`AND s.location_id = ${filters.locationId}` : sql``;
  return sql`WITH sold AS (
       SELECT si.variant_id,
              SUM(si.quantity) AS sold_qty,
              SUM(si.quantity * si.unit_price) AS gross_revenue,
              SUM(COALESCE((m.metadata->'sackAllocation'->>'bookedCost')::numeric, si.quantity * si.unit_cost)) AS gross_cost
       FROM retail_pos_sale_items si
       JOIN retail_pos_sales s ON s.id = si.sale_id AND s.company_id = si.company_id
       LEFT JOIN retail_stock_movements m ON m.company_id = si.company_id
         AND m.event_key = 'sale:' || s.id::text || ':' || si.id::text
         AND m.movement_type = 'sale' AND m.reference_type = 'retail_pos_sale'
         AND m.variant_id = si.variant_id AND m.location_id = s.location_id
       WHERE si.company_id = ${filters.companyId} AND s.status = 'completed'
         AND s.created_at >= ${from} AND s.created_at < ${to} ${locationClause}
       GROUP BY si.variant_id
     ), returned AS (
       SELECT ri.variant_id,
              SUM(ri.quantity) AS returned_qty,
              SUM(ri.quantity * ri.unit_price) AS returned_revenue,
              SUM(CASE WHEN ri.restocked THEN
                COALESCE((m.metadata->'sackReturnAllocation'->>'bookedCost')::numeric, ri.quantity * si.unit_cost)
                ELSE 0 END) AS returned_cost
       FROM retail_pos_return_items ri
       JOIN retail_pos_returns r ON r.id = ri.return_id AND r.company_id = ri.company_id
       JOIN retail_pos_sale_items si ON si.id = ri.sale_item_id
       JOIN retail_pos_sales s ON s.id = r.sale_id AND s.company_id = r.company_id
       LEFT JOIN retail_stock_movements m ON m.company_id = ri.company_id
         AND m.event_key = 'return:' || r.id::text || ':' || ri.id::text
         AND m.movement_type = 'return' AND m.reference_type = 'retail_pos_return'
         AND m.variant_id = ri.variant_id AND m.location_id = s.location_id
       -- Canceled sales are left out of the sold CTE, so their earlier returns are left out too.
       WHERE ri.company_id = ${filters.companyId} AND s.status = 'completed'
         AND r.created_at >= ${from} AND r.created_at < ${to} ${locationClause}
       GROUP BY ri.variant_id
     )
     SELECT
       v.id AS variant_id,
       COALESCE(b.name, 'Other / No Brand') AS brand,
       p.name AS style,
       v.color,
       v.size,
       v.barcode,
       v.sku,
       COALESCE(sold.sold_qty, 0) AS sold_qty,
       COALESCE(returned.returned_qty, 0) AS returned_qty,
       COALESCE(sold.gross_revenue, 0) - COALESCE(returned.returned_revenue, 0) AS net_revenue,
       COALESCE(sold.gross_cost, 0) - COALESCE(returned.returned_cost, 0) AS net_cost,
       ROW_NUMBER() OVER (
         ORDER BY COALESCE(sold.gross_revenue, 0) - COALESCE(returned.returned_revenue, 0) DESC, LOWER(p.name), v.color, v.size
       ) AS report_order
     FROM retail_product_variants v
     JOIN retail_products p ON p.id = v.product_id AND p.company_id = v.company_id
     LEFT JOIN retail_brands b ON b.id = p.brand_id AND b.company_id = p.company_id
     LEFT JOIN sold ON sold.variant_id = v.id
     LEFT JOIN returned ON returned.variant_id = v.id
     WHERE ${variantWhere(filters, true)}
       AND (sold.variant_id IS NOT NULL OR returned.variant_id IS NOT NULL)`;
}
