// Extracted from ./dispatchTripFinancialSource.ts
import { sql } from "drizzle-orm";
import type { DbTransaction } from "../../db";
import { resultRows } from "../../lib/queryResult";

export async function readDispatchBalePrices(tx: DbTransaction, companyId: number, orderId: number) {
  return resultRows(
    await tx.execute(sql`
    SELECT cob.bale_id AS "baleId", cob.bale_reference AS "baleReference",
           cob.article_code AS "articleCode", cob.bale_name AS "productName",
           cob.weight::text AS "weightKg", cob.price_used::text AS "savedPrice",
           CASE WHEN COALESCE(cob.price_used, 0) = 0 THEN COALESCE(
             (SELECT CASE WHEN MIN(p.selling_price) = MAX(p.selling_price)
                          THEN ROUND(MIN(p.selling_price), 2) END
                FROM factory_bale_products p
               WHERE p.company_id = o.company_id AND p.selling_price > 0
                 AND UPPER(TRIM(p.article_code)) = UPPER(TRIM(cob.article_code))),
             (SELECT ROUND(p.selling_price, 2)
                FROM factory_bales b
                JOIN factory_bale_products p ON p.id = b.product_id AND p.company_id = b.company_id
               WHERE b.company_id = o.company_id AND b.id = cob.bale_id AND p.selling_price > 0),
             0
           ) ELSE cob.price_used END::text AS "priceUsed"
      FROM customer_order_bales cob
      JOIN customer_orders o ON o.id = cob.order_id
     WHERE o.company_id = ${companyId} AND o.id = ${orderId}
  `)
  );
}
