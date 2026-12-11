import { sql } from "drizzle-orm";
import { db } from "../../../db";

/**
 * Linked-receipt capitalization evidence for the ERP Net Position reconciliation:
 * the historical-periodic receipts' valuation difference and the posted local
 * charge expense entries on their charge vouchers. This cross-checks the
 * canonical report against posted evidence, so it reads the vouchers itself
 * rather than through the balance engine. Uses the posted expense entries, not
 * an estimate based on today's container charges: charge vouchers may be dated
 * after the actual receipt, and both cutoffs are respected.
 */
export async function readLinkedReceiptCapitalizationEvidence(
  companyId: number,
  asOf: string,
  expenseAccountIds: readonly number[]
): Promise<{ variance: string | null; charges: string | null } | undefined> {
  const result = await db.execute(sql`
    WITH receipts AS (
      SELECT r.id, r.trade_id, r.landed_cost, r.local_charge_total,
             SUM(m.value_delta) FILTER (WHERE m.source_type IN ('linked-periodic-original','intercompany-receipt-settlement')) AS actual,
             COALESCE(SUM(m.value_delta) FILTER (WHERE m.source_type='intercompany-periodic-stock-hold'),0) AS hold
      FROM intercompany_destination_receipts r
      JOIN inventory_value_movements m ON m.company_id=r.destination_company_id
        AND m.source_id=r.id::text AND m.movement_date<=${asOf}::date
        AND m.source_type IN ('linked-periodic-original','intercompany-receipt-settlement','intercompany-periodic-stock-hold')
      WHERE r.destination_company_id=${companyId} AND r.posting_date<=${asOf}::date
        AND r.accounting_basis='historical-periodic'
        AND NOT EXISTS (
          SELECT 1 FROM intercompany_audit_events rev
          WHERE rev.event_type='intercompany-linked-receipt-reversed'
            AND rev.event_key='ic-linked-receipt-reversed:'||r.id
            AND CASE WHEN pg_input_is_valid(rev.payload->>'postingDate','date')
              THEN (rev.payload->>'postingDate')::date END<=${asOf}::date
        )
      GROUP BY r.id,r.trade_id,r.landed_cost,r.local_charge_total
    ), active_receipts AS (
      SELECT * FROM receipts WHERE actual IS NOT NULL AND hold=0
    ), charge_ids AS (
      SELECT DISTINCT q.voucher_id FROM intercompany_receipt_local_charge_vouchers q
      JOIN active_receipts r ON r.trade_id=q.trade_id
      WHERE q.destination_company_id=${companyId}
    )
    SELECT COALESCE((SELECT SUM(actual-landed_cost-COALESCE(local_charge_total,0)) FROM active_receipts),0)::text AS variance,
      COALESCE((SELECT SUM(COALESCE(e.base_debit_amount,e.debit_amount)-COALESCE(e.base_credit_amount,e.credit_amount))
        FROM charge_ids q JOIN vouchers v ON v.id=q.voucher_id AND v.company_id=${companyId}
        JOIN voucher_entries e ON e.voucher_id=v.id AND e.company_id=v.company_id
        WHERE v.optional=false AND v.deleted_at IS NULL AND COALESCE(v.effective_date,v.voucher_date)<=${asOf}::date
          AND ${
            expenseAccountIds.length
              ? sql`e.ledger_account_id IN (${sql.join(
                  expenseAccountIds.map((id) => sql`${id}`),
                  sql`, `
                )})`
              : sql`false`
          }),0)::text AS charges
  `);
  return result.rows[0] as { variance: string | null; charges: string | null } | undefined;
}
