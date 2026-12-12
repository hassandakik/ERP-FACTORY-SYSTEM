import { sql } from "drizzle-orm";
import { db } from "../../../db";
import { roundCents } from "../../../lib/money";

/** Use the same underlying worker-advance records for today's and historical
 * reports. Deductions have a recorded creation date; payroll_month alone does
 * not establish that a deduction already happened during a selected month.
 * An opening advance or an active posted advance voucher is required. */
export async function readErpWorkerAdvanceBalance(companyId: number, asOf: string | null): Promise<number> {
  const result = await db.execute(sql`
    SELECT COALESCE(SUM(GREATEST(sa.amount - COALESCE(d.deducted, 0), 0)), 0)::text AS amount
    FROM salary_advances sa
    JOIN employees e ON e.id=sa.employee_id AND e.company_id=sa.company_id AND e.employee_type='Worker'
    LEFT JOIN vouchers v ON v.id=sa.voucher_id AND v.company_id=sa.company_id
      AND v.deleted_at IS NULL AND v.optional=false
      ${asOf ? sql`AND COALESCE(v.effective_date,v.voucher_date)<=${asOf}::date` : sql``}
    LEFT JOIN LATERAL (
      SELECT SUM(sad.deduction_amount) AS deducted
      FROM salary_advance_deductions sad WHERE sad.salary_advance_id=sa.id
        ${asOf ? sql`AND sad.created_at::date<=${asOf}::date` : sql``}
    ) d ON true
    WHERE sa.company_id=${companyId}
      AND (sa.is_opening_balance=true OR v.id IS NOT NULL)
      ${asOf ? sql`AND sa.advance_date<=${asOf}::date` : sql``}
  `);
  const row = result.rows[0];
  if (!row) throw new Error("Worker advance balance unavailable");
  return roundCents(String(row.amount));
}
