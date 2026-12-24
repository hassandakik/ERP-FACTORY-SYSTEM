import type { PoolClient, QueryResult } from "pg";

/** Ids of the masters seedMixedVoucherLedger creates for each company. */
export interface MixedLedgerCompany {
  companyId: number;
  ledgers: number[];
  banks: number[];
  assets: number[];
  suppliers: number[];
  employees: number[];
  factorySuppliers: number[];
  customers: number[];
}

let sequence = 0;

/** The ids an INSERT ... RETURNING id gave back. */
export async function returnedIds(result: Promise<QueryResult<{ id: number }>>): Promise<number[]> {
  return (await result).rows.map((row) => row.id);
}

async function company(client: PoolClient, tag: string): Promise<MixedLedgerCompany> {
  const [companyId] = await returnedIds(
    client.query(
      `INSERT INTO companies (code, name, company_type, base_currency) VALUES ($1::varchar, $1::text, 'erp', 'USD') RETURNING id`,
      [tag]
    )
  );
  const ledgers = await returnedIds(
    client.query(
      `INSERT INTO ledger_accounts (company_id, code, name, account_type)
    SELECT $1, $2::text || 'L' || n, 'Ledger ' || n, (ARRAY['Asset', 'Expense', 'Income', 'Cash'])[1 + n % 4]
      FROM generate_series(1, 8) n RETURNING id`,
      [companyId, tag]
    )
  );
  // Two customers share the first linked account: the lowest customer id owns it.
  const customers = await returnedIds(
    client.query(
      `INSERT INTO customers (company_id, code, legal_name, ledger_account_id)
     SELECT $1, $2::text || 'C' || n, 'Customer ' || n, CASE WHEN n <= 2 THEN $3::int WHEN n = 3 THEN $4::int END
       FROM generate_series(1, 5) n RETURNING id`,
      [companyId, tag, ledgers[0], ledgers[1]]
    )
  );
  return {
    companyId,
    ledgers,
    customers,
    banks: await returnedIds(
      client.query(
        `INSERT INTO bank_accounts (company_id, code, name, bank_name, account_number)
      SELECT $1, $2::text || 'B' || n, 'Bank ' || n, 'Bank', n::text FROM generate_series(1, 2) n RETURNING id`,
        [companyId, tag]
      )
    ),
    assets: await returnedIds(
      client.query(
        `INSERT INTO fixed_assets (company_id, code, name, category, purchase_date, purchase_amount)
      SELECT $1, $2::text || 'A' || n, 'Asset ' || n, 'Plant', '2020-01-01', 0 FROM generate_series(1, 2) n RETURNING id`,
        [companyId, tag]
      )
    ),
    suppliers: await returnedIds(
      client.query(
        `INSERT INTO suppliers (company_id, code, legal_name, email)
      SELECT $1, $2::text || 'S' || n, 'Supplier ' || n, 's@example.test' FROM generate_series(1, 3) n RETURNING id`,
        [companyId, tag]
      )
    ),
    employees: await returnedIds(
      client.query(
        `INSERT INTO employees (company_id, code, first_name, last_name, join_date)
      SELECT $1, $2::text || 'E' || n, 'Emp', n::text, '2020-01-01' FROM generate_series(1, 2) n RETURNING id`,
        [companyId, tag]
      )
    ),
    factorySuppliers: await returnedIds(
      client.query(
        `INSERT INTO factory_suppliers (company_id, name)
      SELECT $1, $2::text || 'F' || n FROM generate_series(1, 2) n RETURNING id`,
        [companyId, tag]
      )
    ),
  };
}

/**
 * Two companies whose vouchers mix everything a balance read must tell apart:
 * deleted and optional vouchers, backdated and future effective dates, lines
 * naming a ledger account and a party at once, lines with no target, customers
 * on linked accounts, accounts of the other company, and lines in USD, CFA/XOF
 * and unresolved legacy currencies. The mix is a fixed function of the line
 * number, so a failure repeats.
 */
export async function seedMixedVoucherLedger(client: PoolClient, vouchers = 420) {
  const tag = `ML${process.pid}${Date.now().toString(36)}${++sequence}`.toUpperCase().slice(-12);
  const main = await company(client, `${tag}M`);
  const other = await company(client, `${tag}O`);
  // Lines naming several targets or none predate the guard that now refuses them.
  await client.query("SET LOCAL session_replication_role = replica");
  for (const [own, foreign] of [
    [main, other],
    [other, main],
  ]) {
    await client.query(
      `WITH numbered AS (
         INSERT INTO vouchers (company_id, voucher_number, voucher_type, voucher_date, effective_date, total_amount,
                               optional, deleted_at, currency)
         SELECT $1, $2::text || n, 'Journal', DATE '2025-01-01' + n % 300,
                CASE WHEN n % 5 = 0 THEN DATE '2025-01-01' + (n * 7) % 300 END, n,
                n % 11 = 0, CASE WHEN n % 13 = 0 THEN now() END, (ARRAY['USD', 'usd', 'CFA', 'EUR'])[1 + n % 4]
           FROM generate_series(1, $3::int) n
         RETURNING id, substr(voucher_number, length($2::text) + 1)::int AS n
       ), lines AS (
         SELECT v.id, v.n, l, v.n * 3 + l AS k, ((v.n * 37 + l * 101) % 9973)::numeric / 100 AS amount
           FROM numbered v CROSS JOIN generate_series(1, 3) l
       )
       INSERT INTO voucher_entries (voucher_id, company_id, ledger_account_id, bank_account_id, fixed_asset_id,
         supplier_id, employee_id, factory_supplier_id, customer_id, debit_amount, credit_amount,
         base_debit_amount, base_credit_amount, transaction_currency, transaction_debit_amount,
         transaction_credit_amount)
       SELECT id, $1,
              CASE WHEN k % 17 = 0 THEN ($11::int[])[1 + k % 8]
                   WHEN k % 3 = 0 OR k % 19 = 0 THEN ($4::int[])[1 + (k / 3) % 8] END,
              CASE WHEN k % 9 = 1 THEN ($5::int[])[1 + k % 2] END,
              CASE WHEN k % 14 = 2 THEN ($6::int[])[1 + k % 2] END,
              CASE WHEN k % 5 IN (0, 1) THEN ($7::int[])[1 + k % 3] END,
              CASE WHEN k % 16 = 3 THEN ($8::int[])[1 + k % 2] END,
              CASE WHEN k % 15 = 4 THEN ($9::int[])[1 + k % 2] END,
              CASE WHEN k % 4 IN (0, 1) THEN ($10::int[])[1 + k % 5] END,
              CASE WHEN k % 2 = 0 THEN amount ELSE 0 END, CASE WHEN k % 2 = 1 THEN amount ELSE 0 END,
              CASE WHEN k % 6 < 3 THEN CASE WHEN k % 2 = 0 THEN round(amount / 7, 2) ELSE 0 END END,
              CASE WHEN k % 6 < 3 THEN CASE WHEN k % 2 = 1 THEN round(amount / 7, 2) ELSE 0 END END,
              CASE WHEN k % 6 < 3 THEN (ARRAY['CFA', 'xof ', 'USD', 'EUR'])[1 + k % 4] WHEN k % 23 = 0 THEN 'EUR' END,
              CASE WHEN k % 6 < 2 THEN CASE WHEN k % 2 = 0 THEN amount * 600 ELSE 0 END END,
              CASE WHEN k % 6 < 2 THEN CASE WHEN k % 2 = 1 THEN amount * 600 ELSE 0 END END
         FROM lines`,
      [
        own.companyId,
        `${tag}${own.companyId}-`,
        vouchers,
        own.ledgers,
        own.banks,
        own.assets,
        own.suppliers,
        own.employees,
        own.factorySuppliers,
        own.customers,
        foreign.ledgers,
      ]
    );
  }
  await client.query("SET LOCAL session_replication_role = origin");
  return { main, other };
}
