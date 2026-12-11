import { pool } from "../../../db";
import { toMoney } from "../../../lib/money";

/** One read of the same contract-scoped payment rows for all three rental totals. */
export async function loadRentalPaymentTotals(contractIds: number[], asOf: string) {
  if (contractIds.length === 0) return [];
  const { rows } = await pool.query<{
    contract_id: string;
    paid: string;
    scheduled: string;
    guarantee_applied: string;
  }>(
    `SELECT contract_id,
            COALESCE(SUM(amount::numeric) FILTER (
              WHERE posting_status IN ('POSTED','HISTORICAL') AND payment_date <= $2
                AND ledger_row_id IS NOT NULL
            ), 0) AS paid,
            COALESCE(SUM(amount::numeric) FILTER (
              WHERE posting_status = 'SCHEDULED'
            ), 0) AS scheduled,
            COALESCE(SUM(amount::numeric) FILTER (
              WHERE notes LIKE '%[Guarantee applied]%'
            ), 0) AS guarantee_applied
       FROM property_payments
      WHERE contract_id = ANY($1)
      GROUP BY contract_id`,
    [contractIds, asOf]
  );
  return rows.map((row) => ({
    contractId: Number(row.contract_id),
    paid: toMoney(row.paid).toNumber(),
    scheduled: toMoney(row.scheduled).toNumber(),
    guaranteeApplied: Number(row.guarantee_applied),
  }));
}
