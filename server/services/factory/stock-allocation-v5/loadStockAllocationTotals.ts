import { db } from "../../../db";
import { sql } from "drizzle-orm";
import { resultRows } from "../../../lib/queryResult";

export async function loadStockAllocationTotals(companyId: number) {
  const [inStockRaw, inLoadingRaw, expectedRaw] = await Promise.all([
    db.execute(
      sql`SELECT COUNT(*)::int AS count FROM factory_bales
              WHERE company_id = ${companyId} AND status = 'IN_STOCK' AND deleted_at IS NULL`
    ),
    db.execute(
      sql`SELECT COUNT(*)::int AS count, COUNT(*) FILTER (WHERE fb.status='RESERVED_FOR_ORDER')::int AS reopened
              FROM customer_order_bales cob
              JOIN factory_bales fb ON fb.id=cob.bale_id AND fb.company_id=${companyId} AND fb.deleted_at IS NULL
              JOIN customer_orders co ON co.id = cob.order_id
              WHERE co.company_id = ${companyId} AND co.deleted_at IS NULL AND co.status = 'LOADING' AND co.proforma_id_used IS NOT NULL`
    ),
    db.execute(
      // Loaded bales are counted once per order and article: counting them again
      // for every expected line passed the 30-second statement limit.
      sql`WITH loaded AS (
                SELECT cob.order_id, fb.article_code, COUNT(*) AS qty
                FROM customer_order_bales cob
                JOIN factory_bales fb ON fb.id = cob.bale_id AND fb.company_id = ${companyId} AND fb.deleted_at IS NULL
                JOIN customer_orders co ON co.id = cob.order_id
                WHERE co.company_id = ${companyId} AND co.deleted_at IS NULL AND co.status IN ('DRAFT','LOADING') AND co.proforma_id_used IS NOT NULL
                GROUP BY cob.order_id, fb.article_code
              )
              SELECT COALESCE(SUM(GREATEST(cel.expected_qty - COALESCE(loaded.qty, 0), 0)), 0)::int AS qty
              FROM customer_order_expected_lines cel
              JOIN customer_orders co ON co.id = cel.order_id
              LEFT JOIN loaded ON loaded.order_id = cel.order_id AND loaded.article_code = cel.article_code
              WHERE co.company_id = ${companyId} AND co.deleted_at IS NULL AND co.status IN ('DRAFT','LOADING') AND co.proforma_id_used IS NOT NULL`
    ),
  ]);

  const stockAvailable =
    Number(resultRows(inStockRaw)[0]?.count ?? 0) + Number(resultRows(inLoadingRaw)[0]?.reopened ?? 0);
  const totalLoaded = Number(resultRows(inLoadingRaw)[0]?.count ?? 0);
  const expectedToLoad = Number(resultRows(expectedRaw)[0]?.qty ?? 0);
  const freeToPromise = stockAvailable - expectedToLoad - totalLoaded;
  return { stockAvailable, totalLoaded, expectedToLoad, freeToPromise };
}
