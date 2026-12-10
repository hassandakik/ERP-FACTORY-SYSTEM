/**
 * Fixture for the exchange-rate store suites (audit item 4.5): one ERP company
 * with company rates (exchange_rates, both quote directions, the XOF alias and a
 * future rate) and one Factory company with factory rates (factory_fx_rates,
 * manual, auto and archived rows). Rows are inserted directly, as the data
 * already in production is, so every reader sees the same facts.
 */
import { pool } from "../../server/db";

export const FX_PREFIX = "fxstore45";

export interface FxRateStoreFixture {
  erpCompanyId: number;
  factoryCompanyId: number;
}

const ERP_RATES: Array<[string, string, string, string]> = [
  // from, to, rate, effective date
  ["USD", "CFA", "600.000000", "2026-01-01"],
  ["EUR", "USD", "1.085000", "2026-02-01"],
  ["USD", "ZMW", "26.750000", "2026-02-15"],
  ["USD", "CFA", "605.500000", "2026-03-01"],
  ["USD", "XOF", "610.250000", "2026-05-01"],
  ["USD", "EUR", "0.921659", "2026-06-01"],
  ["USD", "CFA", "650.000000", "2027-01-01"],
];

const FACTORY_RATES: Array<[string, string, string, string]> = [
  // currency, USD per unit, effective date, source
  ["CFA", "0.00165000", "2026-01-05", "auto"],
  ["EUR", "1.08000000", "2026-01-10", "manual"],
  ["EUR", "1.09000000", "2026-02-01", "auto"],
  ["CFA", "0.00166667", "2026-02-20", "manual"],
  ["EUR", "1.10000000", "2026-03-01", "archived"],
  ["EUR", "1.11500000", "2026-03-01", "manual"],
  ["ZMW", "0.03740000", "2026-04-01", "manual"],
  ["EUR", "1.20000000", "2027-01-01", "manual"],
];

export const FX_DATES = [
  "2025-12-31",
  "2026-01-10",
  "2026-02-01",
  "2026-02-20",
  "2026-03-15",
  "2026-05-02",
  "2026-12-31",
];
export const FX_AMOUNTS = ["1000", "123456.789", "0.01", "-2500.5"];

async function company(name: string, code: string, type: string): Promise<number> {
  const { rows } = await pool.query<{ id: number }>(
    `INSERT INTO companies (name, code, company_type, base_currency) VALUES ($1, $2, $3, 'USD') RETURNING id`,
    [name, code, type]
  );
  return rows[0].id;
}

export async function cleanupFxRateStoreFixture(): Promise<void> {
  const { rows } = await pool.query<{ id: number }>(`SELECT id FROM companies WHERE name LIKE $1`, [`${FX_PREFIX}%`]);
  for (const { id } of rows) {
    await pool.query(`DELETE FROM exchange_rates WHERE company_id = $1`, [id]);
    await pool.query(`DELETE FROM factory_fx_rates WHERE company_id = $1`, [id]);
    await pool.query(`DELETE FROM companies WHERE id = $1`, [id]);
  }
}

export async function seedFxRateStoreFixture(): Promise<FxRateStoreFixture> {
  await cleanupFxRateStoreFixture();
  const erpCompanyId = await company(`${FX_PREFIX} ERP`, `${FX_PREFIX}E`, "erp");
  const factoryCompanyId = await company(`${FX_PREFIX} Factory`, `${FX_PREFIX}F`, "factory");
  for (const [from, to, rate, date] of ERP_RATES) {
    await pool.query(
      `INSERT INTO exchange_rates (company_id, from_currency, to_currency, rate, effective_date) VALUES ($1, $2, $3, $4, $5)`,
      [erpCompanyId, from, to, rate, date]
    );
  }
  for (const [currency, rate, date, source] of FACTORY_RATES) {
    await pool.query(
      `INSERT INTO factory_fx_rates (company_id, currency_code, rate_to_usd, effective_date, source) VALUES ($1, $2, $3, $4, $5)`,
      [factoryCompanyId, currency, rate, date, source]
    );
  }
  return { erpCompanyId, factoryCompanyId };
}
