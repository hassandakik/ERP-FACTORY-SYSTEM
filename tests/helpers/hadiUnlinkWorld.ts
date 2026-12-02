/**
 * Fixture for the reviewed HADI rental unlink (hadiRentalUnlinkService).
 *
 * The service is pinned to companies 1 (HADI) and 13 (Properties), contracts
 * 2/7/8/29/30 and accounts 1007/1021, so this upserts those exact rows inside
 * a rolled-back transaction (withRolledBackPool). Each contract starts on the
 * first of the current business month, so exactly one rental month is due.
 * The first contract's month is paid by a posted Properties receipt; the rest
 * are unpaid and carry their original HADI accrual journal.
 */
import type { PoolClient } from "pg";

import { HADI_UNLINK_CONTRACT_IDS } from "../../server/services/rental/hadiRentalUnlinkPolicy";
import { companyBusinessDate } from "../../server/services/accounting/companyBusinessDate";

export interface HadiUnlinkWorld {
  tag: string;
  asOf: string;
  year: number;
  month: number;
  contracts: Array<{ contractId: number; unitId: number; unitNumber: string; monthId: number; accrualId: number }>;
  paymentId: number;
  receiptVoucherId: number;
  q: <T = Record<string, unknown>>(text: string, params?: unknown[]) => Promise<T[]>;
}

const RENT = "100.00";

export async function seedHadiUnlinkWorld(client: PoolClient): Promise<HadiUnlinkWorld> {
  const q = async <T = Record<string, unknown>>(text: string, params: unknown[] = []) =>
    (await client.query(text, params)).rows as T[];
  const one = async (text: string, params: unknown[] = []) => Number((await q<{ id: number }>(text, params))[0].id);
  const tag = `HU${Date.now().toString(36)}${Math.floor(Math.random() * 1e4)}`.toUpperCase();
  const ids = [...HADI_UNLINK_CONTRACT_IDS];

  for (const companyId of [1, 13]) {
    await q(`INSERT INTO companies (id, code, name) VALUES ($1, $2, $3) ON CONFLICT (id) DO NOTHING`, [
      companyId,
      `${tag}${companyId}`,
      `${tag} ${companyId}`,
    ]);
  }
  // Explicit ids below must never collide with ids the code under test draws
  // from the sequences; advancing a sequence is harmless if it outlives the rollback.
  for (const table of ["property_contracts", "property_units", "property_monthly_ledger", "vouchers"]) {
    await q(
      `SELECT setval(pg_get_serial_sequence($1, 'id'), GREATEST((SELECT COALESCE(MAX(id), 0) FROM ${table}), 9000))`,
      [table]
    );
  }
  for (const [id, type, side] of [
    [1007, "Expense", "Dr"],
    [1021, "Liability", "Cr"],
  ] as const) {
    await q(
      `INSERT INTO ledger_accounts (id, company_id, code, name, account_type, opening_balance, opening_balance_side, active)
       VALUES ($1, 1, $2, $3, $4, '0', $5, TRUE)
       ON CONFLICT (id) DO UPDATE SET company_id = 1, account_type = EXCLUDED.account_type, active = TRUE, deleted_at = NULL`,
      [id, `${tag}-${id}`, `${tag} ${id}`, type, side]
    );
  }
  // Leftover history on the pinned contract ids would join the plan.
  await q(`DELETE FROM property_payments WHERE contract_id = ANY($1::int[])`, [ids]);
  await q(`DELETE FROM property_monthly_ledger WHERE contract_id = ANY($1::int[])`, [ids]);

  const asOf = await companyBusinessDate(1);
  const [year, month] = asOf.split("-").map(Number);
  const start = `${asOf.slice(0, 7)}-01`;
  const cashAccountId = await one(
    `INSERT INTO ledger_accounts (company_id, code, name, account_type, opening_balance, opening_balance_side)
     VALUES (13, $1, 'Properties Cash', 'Asset', '0', 'Dr') RETURNING id`,
    [`${tag}-CASH`]
  );
  const voucher = (companyId: number, number: string, type: string) =>
    one(
      `INSERT INTO vouchers (company_id, voucher_number, voucher_type, voucher_date, total_amount)
       VALUES ($1, $2, $3, $4, $5) RETURNING id`,
      [companyId, `${tag}-${number}`, type, start, RENT]
    );

  const contracts: HadiUnlinkWorld["contracts"] = [];
  for (const contractId of ids) {
    const unitNumber = `${tag}-W${contractId}`;
    const unitId = await one(
      `INSERT INTO property_units (company_id, module, unit_number, unit_type, location_group)
       VALUES (13, 'PROPERTIES', $1, 'WAREHOUSE', 'Main') RETURNING id`,
      [unitNumber]
    );
    await q(
      `INSERT INTO property_contracts (id, company_id, module, unit_id, tenant_name, start_date, linked_company_id,
         status, rental_amount)
       VALUES ($1, 13, 'PROPERTIES', $2, $3, $4, 1, 'ACTIVE', $5)
       ON CONFLICT (id) DO UPDATE SET company_id = 13, module = 'PROPERTIES', unit_id = EXCLUDED.unit_id,
         tenant_name = EXCLUDED.tenant_name, start_date = EXCLUDED.start_date, linked_company_id = 1,
         status = 'ACTIVE', rental_amount = EXCLUDED.rental_amount, currency = 'USD', is_internal = FALSE,
         guarantee_amount = 0, guarantee_posted_amount = 0, guarantee_posted_to_statement = FALSE`,
      [contractId, unitId, `${tag} tenant ${contractId}`, start, RENT]
    );
    const accrualId = await voucher(1, `ACC${contractId}`, "Journal");
    const narration = `Rent accrual - ${unitNumber} - ${String(month).padStart(2, "0")}/${year}`;
    await q(
      `INSERT INTO voucher_entries (company_id, voucher_id, ledger_account_id, debit_amount, credit_amount, narration)
       VALUES (1, $1, 1007, $2, '0', $3), (1, $1, 1021, '0', $2, $3)`,
      [accrualId, RENT, narration]
    );
    const monthId = await one(
      `INSERT INTO property_monthly_ledger (company_id, module, contract_id, unit_id, year, month, expected_amount,
         accrual_voucher_id)
       VALUES (13, 'PROPERTIES', $1, $2, $3, $4, $5, $6) RETURNING id`,
      [contractId, unitId, year, month, RENT, accrualId]
    );
    contracts.push({ contractId, unitId, unitNumber, monthId, accrualId });
  }

  const paid = contracts[0];
  const receiptVoucherId = await voucher(13, "RCPT", "Receipt");
  await q(`UPDATE property_monthly_ledger SET paid_amount = $1 WHERE id = $2`, [RENT, paid.monthId]);
  const paymentId = await one(
    `INSERT INTO property_payments (company_id, module, contract_id, unit_id, ledger_row_id, voucher_id, cash_account_id,
       amount, payment_date, for_year, for_month, posting_status)
     VALUES (13, 'PROPERTIES', $1, $2, $3, $4, $5, $6, $7, $8, $9, 'POSTED') RETURNING id`,
    [paid.contractId, paid.unitId, paid.monthId, receiptVoucherId, cashAccountId, RENT, start, year, month]
  );
  await q(
    `INSERT INTO property_unit_documents (company_id, module, unit_id, display_name, original_name, file_type,
       size_bytes, file_data)
     VALUES (13, 'PROPERTIES', $1, 'Lease', 'lease.pdf', 'application/pdf', 3, 'abc')`,
    [paid.unitId]
  );
  return { tag, asOf, year, month, contracts, paymentId, receiptVoucherId, q };
}
