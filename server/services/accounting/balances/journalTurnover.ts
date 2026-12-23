import { pool } from "../../../db";

// Gross posted sides for the entire company scope, independent of display filters and paging.
// The caller supplies the server-built combined journal CTE and its positional bindings.
export function journalTurnover(cte: string, scopeValues: unknown[]) {
  return pool.query(
    `${cte}
      SELECT
        j."companyId" AS "companyId",
        j."companyName" AS "companyName",
        j.currency AS currency,
        COUNT(DISTINCT (j."entryType", j.id))::integer AS "voucherCount",
        COALESCE(SUM(CASE WHEN ve.debit_amount > 0 THEN ve.debit_amount ELSE 0 END), 0)::text AS "totalDebits",
        COALESCE(SUM(CASE WHEN ve.credit_amount > 0 THEN ve.credit_amount ELSE 0 END), 0)::text AS "totalCredits"
      FROM combined j
      LEFT JOIN voucher_entries ve
        ON j."entryType" = 'voucher' AND ve.voucher_id = j.id
      GROUP BY j."companyId", j."companyName", j.currency
      ORDER BY j."companyName"`,
    scopeValues
  );
}
