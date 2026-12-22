import Decimal from "decimal.js";
import { sql, type SQL } from "drizzle-orm";
import type { DatabaseOrTransaction } from "../../../db";

// The skipped activity must follow the same line scope and stable ordering as the page.
export async function calculateStatementPageOpening(
  tx: DatabaseOrTransaction,
  companyId: number,
  opening: string,
  scope: SQL,
  offset: number
) {
  let pageOpening = new Decimal(opening);
  if (offset > 0) {
    const skipped = await tx.execute<{ net: string } & Record<string, unknown>>(sql`
      SELECT COALESCE(SUM(s.net),0)::text AS net FROM (
        SELECT COALESCE(ve.debit_amount,0)-COALESCE(ve.credit_amount,0) AS net
        FROM voucher_entries ve JOIN vouchers v ON v.id=ve.voucher_id
        WHERE v.company_id=${companyId} AND ve.company_id=${companyId} AND ${scope}
        ORDER BY COALESCE(v.effective_date,v.voucher_date),ve.id
        LIMIT ${offset}
      ) s
    `);
    pageOpening = pageOpening.plus(skipped.rows[0]?.net ?? "0");
  }
  return pageOpening;
}
