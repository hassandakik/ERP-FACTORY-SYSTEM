import { sql } from "drizzle-orm";
import type { DbTransaction } from "../../../db";

// Use the company-owned product/category snapshots saved on each production
// entry. Match actual bag/toy articles, not every item under BAGS & BELTS or
// TOYS (e.g. belts, cosmetics), or unrelated garbage/clothing articles.
// All three Daily Scan read/write paths use the same visibility policy.
export const AUTO_DAILY_SCAN_PRODUCT_SQL = `(
  LOWER(TRIM(fb.category)) IN ('bags', 'bags & belts', 'toys')
  AND fb.product_name ~* '(^|[^[:alnum:]])(bags?|toys?)([^[:alnum:]]|$)'
)`;

export const DAILY_SCAN_VISIBLE_PRODUCT_SQL = `(
  ${AUTO_DAILY_SCAN_PRODUCT_SQL}
  OR NOT EXISTS (
    SELECT 1 FROM factory_settings fs
    WHERE fs.company_id = fb.company_id
      AND COALESCE(fs.extra_settings->'nonBalePriorityProductIds','[]'::jsonb) @> jsonb_build_array(fb.product_id)
  )
)`;

/** Caller owns the Stock Entry transaction and its company-scoped new bale IDs. */
export async function recordAutomaticDailyScansTx(
  tx: DbTransaction,
  companyId: number,
  baleIds: number[],
  userId: string | null
): Promise<void> {
  if (!baleIds.length) return;
  await tx.execute(sql`
    INSERT INTO factory_daily_bale_scans
      (company_id, scan_date, reference_number, article_code, product_name, weight_kg, scanned_by_user_id)
    SELECT fb.company_id::text, fb.stock_entry_date, fb.reference_number,
      fb.article_code, fb.product_name, fb.weight_kg, ${userId}
    FROM factory_bales fb
    WHERE fb.company_id = ${companyId}
      AND fb.id IN (${sql.join(
        baleIds.map((id) => sql`${id}`),
        sql`, `
      )})
      AND fb.stock_entry_date IS NOT NULL
      AND fb.deleted_at IS NULL
      AND fb.status <> 'DELETED'
      AND ${sql.raw(AUTO_DAILY_SCAN_PRODUCT_SQL)}
    ON CONFLICT (company_id, scan_date, reference_number) DO NOTHING
  `);
}
