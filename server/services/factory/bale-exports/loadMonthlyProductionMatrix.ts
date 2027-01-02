import { productionReportingSource } from "../pendingProductionReporting";
import { db } from "../../../db";
import { sql, eq } from "drizzle-orm";
import { factorySettings } from "@shared/schema";

export async function loadMonthlyProductionMatrix(companyId: number) {
  const [productsResult, monthlyResult, settings] = await Promise.all([
    db.execute(sql`
          SELECT p.id, p.name, p.article_code AS "articleCode",
                 COALESCE(c.name, 'Uncategorized') AS "categoryName"
          FROM factory_bale_products p
          LEFT JOIN factory_categories c ON c.id = p.category_id AND c.company_id = p.company_id
          WHERE p.company_id = ${companyId} AND p.deleted_at IS NULL AND p.active = TRUE
          ORDER BY p.name, p.id
        `),
    db.execute(sql`
          SELECT p.id AS "productId",
                 TO_CHAR(DATE_TRUNC('month', COALESCE(b.stock_entry_date::date, b.created_at::date)), 'YYYY-MM') AS month,
                 COUNT(*)::int AS quantity
          FROM ${await productionReportingSource(companyId)} b
          JOIN factory_bale_products p ON p.company_id = b.company_id AND p.deleted_at IS NULL AND p.active = TRUE
            AND (p.id = b.product_id OR (b.product_id IS NULL AND p.article_code = b.article_code))
          WHERE b.company_id = ${companyId}
            AND b.deleted_at IS NULL
            AND b.status NOT IN ('DELETED', 'REMOVED', 'REPACKED')
          GROUP BY p.id, DATE_TRUNC('month', COALESCE(b.stock_entry_date::date, b.created_at::date))
          ORDER BY month, p.id
        `),
    db
      .select({ extraSettings: factorySettings.extraSettings })
      .from(factorySettings)
      .where(eq(factorySettings.companyId, companyId))
      .limit(1),
  ]);
  return { productsResult, monthlyResult, settings };
}
