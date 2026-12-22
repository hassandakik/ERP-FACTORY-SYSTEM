import { sql } from "drizzle-orm";
import { db } from "../../../db";
import { getPartyBalances } from "./ledgerBalanceEngine";

type RentCashPolicy = {
  incomeId: number;
  withdrawalId: number;
  aliCashId: number;
  wissamCashId?: number;
  depositId: number;
  cutoff: string;
};

// Verified HP ledger IDs are stable when users rename accounts.
// The cutoff applies only to the legacy cash diagnostics.
export const HASSAN_PROPERTIES_RENT_CASH_POLICY: RentCashPolicy = {
  incomeId: 860,
  withdrawalId: 969,
  aliCashId: 4134,
  wissamCashId: 4133,
  depositId: 861,
  cutoff: "2026-10-26",
};

/**
 * The live KPI reconciles to the all-time Rental Income ledger, using the same
 * balance engine as account statements. Subsequent transfers cannot change
 * recognized rent and guarantee receipts remain in their liability ledger.
 * Legacy cash diagnostics are retained for existing consumers.
 */
export async function readPropertiesRentCashBalance(
  companyId: number,
  policy: RentCashPolicy = HASSAN_PROPERTIES_RENT_CASH_POLICY
) {
  const { incomeId, withdrawalId, aliCashId, wissamCashId, depositId, cutoff } = policy;
  const { parties } = await getPartyBalances(db, { companyId, kind: "ledger", ids: [incomeId, depositId] });
  const income = parties.find((party) => party.id === incomeId);
  const deposit = parties.find((party) => party.id === depositId);
  const incomeCents = income ? Math.round(-Number(income.closing) * 100) : NaN;
  const depositCents = deposit ? Math.round(-Number(deposit.closing) * 100) : NaN;
  const incomeReady = income?.accountType === "Income" && !income.deleted && Number.isSafeInteger(incomeCents);
  const depositReady = deposit?.accountType === "Liability" && !deposit.deleted && Number.isSafeInteger(depositCents);
  const result = await db.execute(sql`
    WITH tracked AS MATERIALIZED (
      SELECT id, code, name, account_type, opening_balance, opening_balance_side FROM ledger_accounts
      WHERE company_id = ${companyId} AND deleted_at IS NULL
        AND (id IN (${withdrawalId}, ${aliCashId}) OR id = ${wissamCashId ?? null} OR upper(btrim(code)) = 'PROP-RENT-CASH')
    ), warehouse_contracts AS MATERIALIZED (
      SELECT c.id FROM property_contracts c
      JOIN property_units u ON u.id = c.unit_id AND u.company_id = c.company_id
      WHERE c.company_id = ${companyId} AND c.module = 'PROPERTIES'
        AND u.module = 'PROPERTIES' AND u.unit_type = 'WAREHOUSE'
    ), posted AS MATERIALIZED (
      SELECT id, voucher_number, COALESCE(effective_date::date, voucher_date::date) AS booked_on,
        reversal_of_voucher_id
      FROM vouchers
      WHERE company_id = ${companyId} AND deleted_at IS NULL AND optional = false
    ), source_pairs AS MATERIALIZED (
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
    ), tracked_balance AS (
      SELECT COALESCE(sum(e.debit_amount - e.credit_amount), 0) AS amount
      FROM posted v JOIN voucher_entries e ON e.voucher_id = v.id AND e.company_id = ${companyId}
      JOIN tracked t ON t.id = e.ledger_account_id
    ), other_receipts AS (
      SELECT COALESCE(sum(e.debit_amount - e.credit_amount), 0) AS amount
      FROM receipt_pairs p JOIN voucher_entries e
        ON e.voucher_id = p.voucher_id AND e.ledger_account_id = p.account_id AND e.company_id = ${companyId}
    ), direct_transfers AS (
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
    ), used_total AS (
      SELECT COALESCE(sum(u.used - CASE WHEN u.net > 0
        THEN least(u.net, COALESCE(original.used, 0)) ELSE 0 END), 0) AS amount
      FROM cash_uses u LEFT JOIN cash_uses original ON original.id = u.reversal_of_voucher_id
    )
    SELECT
      (SELECT amount FROM tracked_balance) AS tracked,
      (SELECT amount FROM other_receipts) AS other_receipts,
      COALESCE((SELECT sum(other_net) FROM direct_transfers), 0) AS transfer_offset,
      (SELECT count(*) FROM tracked WHERE id IN (${withdrawalId}, ${aliCashId})) AS required_accounts,
      (SELECT count(*) FROM tracked WHERE upper(btrim(code)) = 'PROP-RENT-CASH') AS cashboxes,
      (SELECT jsonb_agg(jsonb_build_object('id', id, 'name', name, 'accountType', account_type,
        'closing', closing::text) ORDER BY id) FROM cash_rows) AS cash_accounts,
      (SELECT amount FROM used_total) AS money_used
  `);
  const row = result.rows[0];
  const cents = (amount: unknown) => Math.round(Number(amount) * 100);
  const tracked = cents(row?.tracked);
  const otherReceipts = cents(row?.other_receipts);
  const transferOffset = cents(row?.transfer_offset);
  const ready =
    Number(row?.required_accounts) === 2 &&
    Number(row?.cashboxes) <= 1 &&
    [tracked, otherReceipts, transferOffset, tracked + otherReceipts + transferOffset].every(Number.isSafeInteger);

  // Never infer a balanced result from missing accounts or an incomplete query.
  const cashRows = Array.isArray(row?.cash_accounts) ? row.cash_accounts : [];
  const accounts = cashRows.map((item: { id: number; name: string; accountType: string; closing: string }) => ({
    id: item.id,
    name: item.name,
    balanceCents: item.closing == null ? NaN : cents(item.closing),
  }));
  const moneyUsedCents = row?.money_used == null ? NaN : cents(row.money_used);
  const otherCashCents = otherReceipts + transferOffset;
  const receivedCents = incomeCents + depositCents;
  const accountedCents = accounts.reduce((sum, account) => sum + account.balanceCents, 0)
    + moneyUsedCents + otherCashCents;
  const differenceCents = receivedCents - accountedCents;
  const cashReady = ready && incomeReady && depositReady &&
    (wissamCashId === undefined || accounts.some(account => account.id === wissamCashId)) &&
    cashRows.every(item => ["Cash", "Bank", "Asset"].includes(item.accountType)) &&
    accounts.every(account => Number.isSafeInteger(account.id) && Number.isSafeInteger(account.balanceCents)) &&
    [moneyUsedCents, otherCashCents, receivedCents, accountedCents, differenceCents].every(Number.isSafeInteger);

  return {
    cashReconciliation: cashReady ? {
      accounts, incomeId, depositId, moneyUsedCents, otherCashCents, receivedCents, accountedCents, differenceCents,
    } : null,
    rentAndCashBalance: incomeReady ? incomeCents : null,
    depositBalance: depositReady ? depositCents : null,
    tracked: ready ? tracked : null,
    otherReceipts: ready ? otherReceipts : null,
    transferOffset: ready ? transferOffset : null,
  };
}
