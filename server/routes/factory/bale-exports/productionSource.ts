// Extracted from ./monthly-production-drilldown.ts
import { productionReportingSource } from "../../../services/factory/pendingProductionReporting";
import { sql } from "drizzle-orm";

export type Period = { productId: number; months: string[] };

// IMPORTANT: This is deliberately identical to the matrix counting rule.
// One active, non-deleted bale = one produced bale, even if its stock status
// has subsequently changed or it was imported without a worker.
export async function productionSource(companyId: number, period: Period) {
  const monthParams = sql.join(
    period.months.map((month) => sql`${month}`),
    sql`, `
  );
  return sql`
    FROM ${await productionReportingSource(companyId)} b
    JOIN factory_bale_products p
      ON p.company_id = b.company_id AND p.deleted_at IS NULL AND p.active = TRUE
      AND (p.id = b.product_id OR (b.product_id IS NULL AND p.article_code = b.article_code))
    LEFT JOIN factory_workers fw ON fw.id = b.finalized_by AND fw.company_id = b.company_id
    LEFT JOIN locations l ON l.id = b.erp_location_id AND l.company_id = b.company_id
    WHERE b.company_id = ${companyId}
      AND p.id = ${period.productId}
      AND b.deleted_at IS NULL
      AND b.status NOT IN ('DELETED', 'REMOVED', 'REPACKED')
      AND TO_CHAR(DATE_TRUNC('month', COALESCE(b.stock_entry_date::date, b.created_at::date)), 'YYYY-MM')
          IN (${monthParams})
  `;
}
