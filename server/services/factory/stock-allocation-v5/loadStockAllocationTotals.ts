import { db } from "../../../db";
import { sql } from "drizzle-orm";
import { resultRows } from "../../../lib/queryResult";

export async function loadStockAllocationTotals(companyId: number) {
  const [inStockRaw, inLoadingRaw, expectedRaw] = await Promise.all([
    db.execute(
      sql`SELECT COUNT(*)::int AS count FROM factory_bales
              WHERE company_id = ${companyId} AND status = 'IN_STOCK'`
    ),
    db.execute(
      sql`SELECT COUNT(*)::int AS count
              FROM customer_order_bales cob
              JOIN customer_orders co ON co.id = cob.order_id
              WHERE co.company_id = ${companyId} AND co.deleted_at IS NULL AND co.status = 'LOADING' AND co.proforma_id_used IS NOT NULL`
    ),
    db.execute(
      sql`SELECT COALESCE(SUM(cel.expected_qty),0)::int AS qty
              FROM customer_order_expected_lines cel
              JOIN customer_orders co ON co.id = cel.order_id
              WHERE co.company_id = ${companyId} AND co.deleted_at IS NULL AND co.status IN ('DRAFT','LOADING') AND co.proforma_id_used IS NOT NULL`
    ),
  ]);

  const stockAvailable = Number(resultRows(inStockRaw)[0]?.count ?? 0);
  const totalLoaded = Number(resultRows(inLoadingRaw)[0]?.count ?? 0);
  const expectedToLoad = Number(resultRows(expectedRaw)[0]?.qty ?? 0);
  const freeToPromise = stockAvailable - expectedToLoad - totalLoaded;
  return { stockAvailable, totalLoaded, expectedToLoad, freeToPromise };
}
