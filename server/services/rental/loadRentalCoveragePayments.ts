import { pool } from "../../db";

/** Batch effective payment amounts using the same date/status rules as the
 * current rental balance, joined to their allocated monthly rows. */
export async function loadRentalCoveragePayments(contractIds: number[], asOf: string) {
  const result = new Map<number, Map<number, string>>();
  if (!contractIds.length) return result;
  const { rows } = await pool.query<{ contract_id: string; year: number; month: number; paid: string }>(
    `SELECT m.contract_id,m.year,m.month,SUM(p.amount::numeric)::text AS paid
       FROM property_monthly_ledger m JOIN property_payments p
         ON p.ledger_row_id=m.id AND p.contract_id=m.contract_id
      WHERE m.contract_id=ANY($1) AND p.posting_status IN ('POSTED','HISTORICAL')
        AND p.payment_date <= $2
      GROUP BY m.contract_id,m.year,m.month`,
    [contractIds, asOf]
  );
  for (const row of rows) {
    const key = Number(row.contract_id);
    const months = result.get(key) ?? new Map<number, string>();
    months.set(Number(row.year) * 100 + Number(row.month), row.paid);
    result.set(key, months);
  }
  return result;
}
