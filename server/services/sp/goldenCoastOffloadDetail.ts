import { getPartyBalance } from "../accounting/balances/ledgerBalanceEngine";
import { db, pool } from "../../db";
import { GC_OFFLOAD_VIEW_BASE } from "@shared/goldenCoastDaybookIds";
import {
  gcChargeDescriptionSql,
  gcExplicitChargeCreditSql,
  gcOffloadSourcesSql,
} from "../../routes/voucher/goldenCoastDaybookSql";

/** Uses the exact same eligibility and account provenance as the Daybook. */
export async function readGcOffloadDetail(companyId: number, offloadId: number) {
  const result = await pool.query(
    `
    WITH sources AS (${gcOffloadSourcesSql})
    SELECT jsonb_build_object(
      'id', -(${GC_OFFLOAD_VIEW_BASE}::bigint + s.offload_id), 'goldenCoastOffload', true,
      'receiptJournalId', s.voucher_id, 'companyId', s.company_id, 'containerId', s.container_id,
      'containerNumber', s.container_number, 'locationId', s.location_id, 'locationName', s.location_name,
      'offloadedAt', s.offload_date, 'optional', false,
      'totalBales', s.total_qty::text, 'duties', s.duties::text, 'transportFees', s.transport::text,
      'officeCharges', '0', 'transferCharges', '0', 'totalCharges', s.total_landed_cost_usd::text,
      'additionalCostPerBale', (s.total_landed_cost_usd / NULLIF(s.total_qty, 0))::text,
      'containerChargesTotal', invoice.adjustment::text, 'postedLandedValue', s.total_final_cost_usd::text,
      'poCharges', jsonb_build_object('freight', 0, 'surcharge', 0, 'fumigation', 0,
        'documentCharges', 0, 'discount', 0, 'otherCharges', invoice.adjustment, 'total', invoice.adjustment),
      'additionalCharges', COALESCE((
        SELECT jsonb_agg(extra.payload ORDER BY extra.sort_id)
        FROM (
          SELECT oc.id AS sort_id, jsonb_build_object('id', oc.id,
            'chargeType', COALESCE(NULLIF(trim(oc.description), ''), 'Other charges'),
            'amount', oc.amount_usd::text) AS payload
          FROM sp_offload_charges oc
          WHERE oc.company_id = s.company_id AND oc.offload_id = s.offload_id
            AND oc.charge_type NOT IN ('transport', 'duty')
          UNION ALL SELECT 0, jsonb_build_object('id', 0,
            'chargeType', 'Net supplier invoice freight, fees and discount (already included)',
            'amount', invoice.adjustment::text) WHERE invoice.adjustment <> 0
        ) extra
      ), '[]'::jsonb),
      'items', (
        SELECT jsonb_agg(jsonb_build_object('id', sm.id, 'stockItemId', sm.stock_item_id,
          'stockItemName', COALESCE(si.name, sm.description), 'stockItemCode', COALESCE(si.code, sm.article_code),
          'quantity', sm.qty_in::text, 'rate', sm.final_unit_cost_usd::text,
          'totalValue', round(sm.qty_in * sm.final_unit_cost_usd, 2)::text) ORDER BY sm.id)
        FROM sp_stock_movements sm
        LEFT JOIN stock_items si ON si.id = sm.stock_item_id AND si.company_id = s.company_id
        WHERE sm.company_id = s.company_id AND sm.offload_id = s.offload_id AND sm.qty_in > 0
      )
    ) AS payload
    FROM sources s
    CROSS JOIN LATERAL (
      SELECT s.total_base_cost_usd - COALESCE(sum(sm.qty_in * sm.base_unit_cost_usd), 0) AS adjustment
      FROM sp_stock_movements sm WHERE sm.company_id = s.company_id AND sm.offload_id = s.offload_id
    ) invoice
    WHERE s.offload_id = $2
  `,
    [companyId, offloadId]
  );
  return result.rows[0]?.payload ?? null;
}

/** Each row is an allocation of the posted stock debit and funding credit.
 * No voucher is posted here; the underlying journal remains the audit record.
 */
export async function readGcChargeEntries(companyId: number, chargeId: number) {
  const result = await pool.query<{
    payload: Array<{
      id: number;
      ledgerAccountId: number | null;
      bankAccountId?: number | null;
      accountName: string;
      debitAmount: string;
      creditAmount: string;
      narration: string;
    }>;
  }>(
    `
    WITH sources AS (${gcOffloadSourcesSql})
    SELECT jsonb_build_array(
      jsonb_build_object('id', s.debit_id, 'ledgerAccountId', s.debit_account_id,
        'accountName', s.debit_name, 'debitAmount', oc.amount_usd::text, 'creditAmount', '0',
        'narration', ${gcChargeDescriptionSql}),
      jsonb_build_object('id', COALESCE(selected_credit.id, s.credit_id),
        'ledgerAccountId', CASE WHEN selected_credit.id IS NOT NULL THEN selected_credit.ledger_account_id ELSE s.credit_ledger_id END,
        'bankAccountId', CASE WHEN selected_credit.id IS NOT NULL THEN selected_credit.bank_account_id ELSE s.credit_bank_id END,
        'accountName', COALESCE(selected_credit.name, s.credit_name), 'debitAmount', '0', 'creditAmount', oc.amount_usd::text,
        'narration', ${gcChargeDescriptionSql})
    ) AS payload
    FROM sources s
    JOIN sp_offload_charges oc ON oc.offload_id = s.offload_id AND oc.company_id = s.company_id
    LEFT JOIN LATERAL (${gcExplicitChargeCreditSql("s.voucher_id", "s.container_id")}) selected_credit ON true
    WHERE oc.id = $2 AND oc.amount_usd > 0
      AND (selected_credit.id IS NOT NULL OR (oc.credit_ledger_account_id IS NULL AND oc.credit_bank_account_id IS NULL AND s.credit_id IS NOT NULL))
  `,
    [companyId, chargeId]
  );
  const entries = result.rows[0]?.payload;
  if (!entries) return null;
  return Promise.all(
    entries.map(async (entry) => {
      const id = entry.ledgerAccountId ?? entry.bankAccountId;
      if (!id) return entry;
      const balance = await getPartyBalance(db, {
        companyId,
        kind: entry.ledgerAccountId != null ? "ledger" : "bank",
        id,
      });
      return { ...entry, bookBalance: balance?.closing == null ? undefined : String(balance.closing) };
    })
  );
}
