import { sql } from "drizzle-orm";
import type { DbTransaction } from "../../../db";

/** Whether the proforma's per-kg rate or pricing mode changed after this order was invoiced; a finalized sale is not repriced. */
export async function perKgRatesChangedTx(tx: DbTransaction, proformaId: number, oid: number): Promise<boolean> {
  const drift = await tx.execute(sql`
            SELECT EXISTS (
              SELECT 1 FROM customer_order_lines l
              LEFT JOIN customer_proforma_lines p
                ON p.proforma_id = ${proformaId}
               AND LOWER(p.article_code) = LOWER(l.article_code)
              WHERE l.order_id = ${oid}
                AND (l.pricing_mode = 'per_kg' OR COALESCE(p.pricing_mode,'per_bale') = 'per_kg')
                AND (
                  p.id IS NULL OR COALESCE(p.pricing_mode,'per_bale') <> l.pricing_mode
                  OR ABS(COALESCE(p.price_per_kg,0) - COALESCE(l.price_per_kg,0)) > 0.0000005
                )
            ) AS changed
          `);
  return drift.rows[0]?.changed === true;
}
