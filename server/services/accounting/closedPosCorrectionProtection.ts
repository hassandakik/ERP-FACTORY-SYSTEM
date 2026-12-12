import { sql } from "drizzle-orm";
import type { DbTransaction } from "../../db";
import { CLOSED_POS_PRICE_SOURCE, CLOSED_POS_PRICE_MODULE } from "@shared/closedPosPriceCorrection";

export const CLOSED_POS_CORRECTION_IMMUTABLE =
  "A closed-period POS correction and its original sale cannot be rewritten or independently reversed. Use the linked correction workflow.";

/** This is independent of the fiscal period remaining closed. Reopening a period
 * cannot silently retire a later correction while leaving its ledger intact. */
export async function hasClosedPosCorrectionHistoryTx(
  tx: Pick<DbTransaction, "execute">,
  companyId: number,
  voucherId: number
): Promise<boolean> {
  const result = await tx.execute(sql`
    SELECT 1 FROM accounting_posting_requests
     WHERE company_id=${companyId} AND source_type=${CLOSED_POS_PRICE_SOURCE}
       AND (voucher_id=${voucherId} OR source_id LIKE ${String(voucherId) + ":%"})
     LIMIT 1
  `);
  return result.rows.length > 0;
}

export function isClosedPosCorrectionVoucher(voucher: { sourceModule?: string | null }): boolean {
  return voucher.sourceModule === CLOSED_POS_PRICE_MODULE;
}
