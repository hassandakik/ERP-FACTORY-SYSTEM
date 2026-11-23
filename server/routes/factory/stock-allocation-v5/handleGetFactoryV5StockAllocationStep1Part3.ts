// Extracted from ./handleGetFactoryV5StockAllocationStep1.ts
import { db } from "../../../db";
import { sql } from "drizzle-orm";
import { sqlArray } from "../../../lib/sqlArray";
import type { handleGetFactoryV5StockAllocationStep1Part1 } from "./handleGetFactoryV5StockAllocationStep1Part1";

export async function handleGetFactoryV5StockAllocationStep1Part3({
  proformaIds,
  companyId,
}: Pick<
  Extract<Awaited<ReturnType<typeof handleGetFactoryV5StockAllocationStep1Part1>>, { done: false }>,
  "proformaIds" | "companyId"
>) {
  // 5b. Backfill: Insert expected lines for any V5 DRAFT or LOADING containers that were
  //     created before Phase B or linked via the link-proforma endpoint.
  //     Idempotent — NOT EXISTS guard prevents duplicates.
  //     V5 guard: proformaIdUsed IS NOT NULL
  //
  //     IMPORTANT: Extending to LOADING does NOT change the expectedToLoad formula.
  //     expectedToLoad still counts DRAFT orders only (see step 9 below).
  //     LOADING expected lines are for container detail/progress display only.
  if (proformaIds.length > 0) {
    try {
      await db.execute(
        // NOT EXISTS is the fast path — avoids any write when rows already exist.
        // ON CONFLICT DO NOTHING is the race-condition safety net for concurrent GETs
        // that both reach the backfill simultaneously before the first one commits.
        // Together these make the backfill fully idempotent with no duplicates.
        sql`INSERT INTO customer_order_expected_lines
                  (company_id, order_id, proforma_id, proforma_line_id, article_code, product_name, expected_qty)
                SELECT co.company_id, co.id, co.proforma_id_used, cpl.id,
                       cpl.article_code, cpl.product_name, cpl.quantity
                FROM customer_orders co
                JOIN customer_proforma_lines cpl ON cpl.proforma_id = co.proforma_id_used
                WHERE co.company_id = ${companyId}
                  AND co.status IN ('DRAFT', 'LOADING')
                  AND co.proforma_id_used IS NOT NULL
                  AND co.proforma_id_used = ANY(${sqlArray(proformaIds)})
                  AND NOT EXISTS (
                    SELECT 1 FROM customer_order_expected_lines cel
                    WHERE cel.order_id = co.id AND cel.article_code = cpl.article_code
                  )
                ON CONFLICT (order_id, article_code) DO NOTHING`
      );
    } catch {
      // Non-fatal: backfill failure must never block the GET response
    }
  }
}
