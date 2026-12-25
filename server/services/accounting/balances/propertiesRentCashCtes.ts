import { sql } from "drizzle-orm";
import type { RentCashPolicy } from "./propertiesRentCashBalance";

type HistoricalPairs = NonNullable<RentCashPolicy["historicalGuaranteeTransfers"]>;

/** Guarantees received and passed on before the cut-off, proven by reviewed pairs of vouchers. */
export function historicalGuaranteeCtes(
  companyId: number,
  { depositId, cutoff }: RentCashPolicy,
  historicalPairs: HistoricalPairs
) {
  return sql`historical_pair_config AS (
      SELECT "receiptId" AS receipt_id, "transferId" AS transfer_id,
        "cashId" AS cash_id, "destinationId" AS destination_id
      FROM jsonb_to_recordset(${JSON.stringify(historicalPairs)}::jsonb)
        AS h("receiptId" integer, "transferId" integer, "cashId" integer, "destinationId" integer)
    ), historical_valid_pairs AS MATERIALIZED (
      SELECT h.*
      FROM historical_pair_config h
      JOIN posted r ON r.id = h.receipt_id
      JOIN posted t ON t.id = h.transfer_id
      WHERE r.booked_on = t.booked_on AND r.booked_on <= ${cutoff}::date
        AND r.currency = 'USD' AND t.currency = 'USD'
        AND r.reversal_of_voucher_id IS NULL AND t.reversal_of_voucher_id IS NULL
        AND h.receipt_id <> h.transfer_id
        AND h.cash_id <> h.destination_id AND h.cash_id <> ${depositId}
        AND h.destination_id <> ${depositId}
        AND NOT EXISTS (SELECT 1 FROM tracked a WHERE a.id IN (h.cash_id, h.destination_id))
        -- Each voucher may substantiate only one pair, in either role.
        AND (SELECT count(*) FROM historical_pair_config c
          WHERE c.receipt_id IN (h.receipt_id, h.transfer_id)
             OR c.transfer_id IN (h.receipt_id, h.transfer_id)) = 1
        AND NOT EXISTS (SELECT 1 FROM posted rev WHERE rev.reversal_of_voucher_id IN (h.receipt_id, h.transfer_id))
        -- Do not count the same historical receipt/transfer again if an
        -- account migration has already brought it into tracked cash.
        AND NOT EXISTS (
          SELECT 1 FROM posted m
          JOIN voucher_entries e ON e.company_id = ${companyId} AND e.voucher_id = m.id
          JOIN tracked a ON a.id = e.ledger_account_id
          WHERE (m.voucher_number LIKE 'AM-%-' || h.receipt_id::text
              OR m.voucher_number LIKE 'AM-%-' || h.transfer_id::text)
            AND e.debit_amount > e.credit_amount
        )
    ), historical_guarantees AS (
      SELECT COALESCE(sum(r.amount), 0) AS amount
      FROM historical_valid_pairs h
      JOIN LATERAL (
        SELECT sum(e.debit_amount) FILTER (WHERE e.ledger_account_id = h.cash_id) AS amount
        FROM voucher_entries e
        WHERE e.company_id = ${companyId} AND e.voucher_id = h.receipt_id
        HAVING count(*) = 2 AND count(*) FILTER (WHERE e.ledger_account_id = h.cash_id
          AND e.debit_amount > 0 AND e.credit_amount = 0) = 1
          AND count(*) FILTER (WHERE e.ledger_account_id = ${depositId}
          AND e.credit_amount > 0 AND e.debit_amount = 0) = 1
          AND bool_and(e.bank_account_id IS NULL AND e.fixed_asset_id IS NULL AND e.supplier_id IS NULL
            AND e.employee_id IS NULL AND e.customer_id IS NULL AND e.factory_supplier_id IS NULL)
          AND sum(e.debit_amount - e.credit_amount) = 0
      ) r ON true
      JOIN LATERAL (
        SELECT sum(e.credit_amount) FILTER (WHERE e.ledger_account_id = h.cash_id) AS amount
        FROM voucher_entries e
        WHERE e.company_id = ${companyId} AND e.voucher_id = h.transfer_id
        HAVING count(*) = 2 AND count(*) FILTER (WHERE e.ledger_account_id = h.cash_id
          AND e.credit_amount > 0 AND e.debit_amount = 0) = 1
          AND count(*) FILTER (WHERE e.ledger_account_id = h.destination_id
          AND e.debit_amount > 0 AND e.credit_amount = 0) = 1
          AND bool_and(e.bank_account_id IS NULL AND e.fixed_asset_id IS NULL AND e.supplier_id IS NULL
            AND e.employee_id IS NULL AND e.customer_id IS NULL AND e.factory_supplier_id IS NULL)
          AND sum(e.debit_amount - e.credit_amount) = 0
      ) t ON t.amount = r.amount
`;
}

/** Warehouse receipts after the cut-off that went to an account outside the tracked ones, with their reversals. */
export function warehouseReceiptCtes(companyId: number, { depositId, cutoff }: RentCashPolicy) {
  return sql`source_pairs AS MATERIALIZED (
      SELECT DISTINCT p.voucher_id, p.cash_account_id AS account_id
      FROM property_payments p JOIN warehouse_contracts c ON c.id = p.contract_id
      JOIN posted v ON v.id = p.voucher_id
      JOIN ledger_accounts a ON a.id = p.cash_account_id AND a.company_id = p.company_id
      WHERE p.company_id = ${companyId} AND p.posting_status = 'POSTED'
        AND v.booked_on > ${cutoff}::date
      UNION
      SELECT DISTINCT v.id, e.ledger_account_id
      FROM posted v JOIN warehouse_contracts c
        ON v.voucher_number ~ ('^GUAR(-REFUND)?-[0-9]+-' || c.id || chr(36))
      JOIN voucher_entries e ON e.voucher_id = v.id AND e.company_id = ${companyId}
      JOIN ledger_accounts a ON a.id = e.ledger_account_id AND a.company_id = ${companyId}
      WHERE v.booked_on > ${cutoff}::date AND a.account_type IN ('Cash', 'Bank', 'Asset')
        AND EXISTS (
          SELECT 1 FROM voucher_entries d
          WHERE d.voucher_id = v.id AND d.company_id = ${companyId} AND d.ledger_account_id = ${depositId}
        )
    ), other_pairs AS MATERIALIZED (
      SELECT * FROM source_pairs WHERE account_id NOT IN (SELECT id FROM tracked)
    ), other_accounts AS MATERIALIZED (
      SELECT DISTINCT account_id AS id FROM other_pairs
    ), receipt_pairs AS (
      SELECT * FROM other_pairs
      UNION
      SELECT v.id, p.account_id FROM other_pairs p JOIN posted v ON v.reversal_of_voucher_id = p.voucher_id
`;
}

/** Transfers straight between a tracked account and another one, and what each voucher used from tracked cash. */
export function cashMovementCtes(companyId: number, { incomeId, depositId, cutoff }: RentCashPolicy) {
  return sql`direct_transfers AS (
      SELECT v.id, sum(e.debit_amount - e.credit_amount) FILTER (WHERE o.id IS NOT NULL) AS other_net
      FROM posted v JOIN voucher_entries e ON e.voucher_id = v.id AND e.company_id = ${companyId}
      LEFT JOIN tracked t ON t.id = e.ledger_account_id
      LEFT JOIN other_accounts o ON o.id = e.ledger_account_id
      WHERE v.booked_on > ${cutoff}::date
        AND NOT EXISTS (SELECT 1 FROM source_pairs s WHERE s.voucher_id = v.id)
        AND NOT EXISTS (SELECT 1 FROM receipt_pairs s WHERE s.voucher_id = v.id)
      GROUP BY v.id
      HAVING count(DISTINCT e.ledger_account_id) = 2
        AND bool_and(e.ledger_account_id IS NOT NULL AND e.bank_account_id IS NULL
          AND e.fixed_asset_id IS NULL AND e.supplier_id IS NULL AND e.employee_id IS NULL
          AND e.customer_id IS NULL AND e.factory_supplier_id IS NULL)
        AND count(DISTINCT t.id) = 1 AND count(DISTINCT o.id) = 1
        AND sum(e.debit_amount - e.credit_amount) = 0
    ), cash_movements AS MATERIALIZED (
      SELECT t.id AS account_id, v.id AS voucher_id, sum(e.debit_amount - e.credit_amount) AS net
      FROM posted v JOIN voucher_entries e ON e.voucher_id = v.id AND e.company_id = ${companyId}
      JOIN tracked t ON t.id = e.ledger_account_id
      GROUP BY t.id, v.id
    ), cash_rows AS (
      SELECT t.id, t.name, t.account_type,
        COALESCE(CASE WHEN t.opening_balance_side = 'Cr' THEN -t.opening_balance ELSE t.opening_balance END, 0)
          + COALESCE(sum(m.net), 0) AS closing
      FROM tracked t LEFT JOIN cash_movements m ON m.account_id = t.id
      GROUP BY t.id, t.name, t.account_type, t.opening_balance, t.opening_balance_side
    ), cash_by_voucher AS (
      SELECT voucher_id, sum(net) AS net FROM cash_movements GROUP BY voucher_id
    ), cash_uses AS (
      SELECT v.id, v.reversal_of_voucher_id, m.net,
        CASE WHEN m.net < 0 AND NOT EXISTS (SELECT 1 FROM direct_transfers d WHERE d.id = v.id)
          THEN greatest(0, -m.net - greatest(0, COALESCE((
            SELECT sum(e.debit_amount - e.credit_amount) FROM voucher_entries e
            WHERE e.voucher_id = v.id AND e.company_id = ${companyId}
              AND e.ledger_account_id IN (${incomeId}, ${depositId})
          ), 0))) ELSE 0 END AS used
      FROM cash_by_voucher m JOIN posted v ON v.id = m.voucher_id
`;
}
