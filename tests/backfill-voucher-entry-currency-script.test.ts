/**
 * The historical currency backfill (scripts/backfill-voucher-entry-currency-amounts.mjs)
 * run as an operator runs it, against committed rows of a throwaway company:
 * without --apply it only reports and prints a confirmation token, --apply
 * refuses a wrong token, and with the dry run's token it repairs the legacy
 * CFA line from the rate stored on its voucher, never the company's latest
 * rate. Legacy lines are written with the normalization triggers suspended,
 * as pre-migration rows were.
 */
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { pool } from "../server/db";
import { defined } from "@shared/defined";

const run = promisify(execFile);
const SCRIPT = "scripts/backfill-voucher-entry-currency-amounts.mjs";
const CODE = `BFG4${process.pid}${Date.now().toString(36)}`.toUpperCase().slice(0, 20);
let companyId = 0;

async function backfill(...args: string[]) {
  try {
    const { stdout } = await run(process.execPath, [SCRIPT, "--company", String(companyId), ...args], {
      env: process.env,
    });
    return { code: 0, out: stdout };
  } catch (error) {
    const failed = error as { code?: number; stdout?: string; stderr?: string };
    return { code: failed.code ?? 1, out: `${failed.stdout ?? ""}${failed.stderr ?? ""}` };
  }
}

async function legacyLines() {
  const { rows } = await pool.query(
    `SELECT ve.transaction_currency, ve.transaction_debit_amount::text AS native, ve.base_debit_amount::text AS base,
            ve.historical_exchange_rate::text AS rate
       FROM voucher_entries ve JOIN vouchers v ON v.id = ve.voucher_id
      WHERE v.company_id = $1 AND ve.debit_amount > 0`,
    [companyId]
  );
  return rows;
}

async function withTriggersSuspended(
  work: (query: (text: string, params?: unknown[]) => Promise<unknown>) => Promise<void>
) {
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    await client.query("SET LOCAL session_replication_role = replica");
    await client.query("SELECT set_config('app.company_scope_maintenance', 'on', true)");
    await work((text, params) => client.query(text, params));
    await client.query("COMMIT");
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
}

beforeAll(async () => {
  await withTriggersSuspended(async (query) => {
    const company = (await query(
      `INSERT INTO companies (code, name, company_type, base_currency) VALUES ($1::varchar, $1::text, 'erp', 'USD')
       RETURNING id`,
      [CODE]
    )) as { rows: Array<{ id: number }> };
    companyId = company.rows[0].id;
    const account = async (code: string, type: string) =>
      (
        (await query(
          `INSERT INTO ledger_accounts (company_id, code, name, account_type) VALUES ($1, $2::varchar, $2::text, $3)
           RETURNING id`,
          [companyId, `${CODE}${code}`, type]
        )) as { rows: Array<{ id: number }> }
      ).rows[0].id;
    const cash = await account("C", "Cash");
    const sales = await account("S", "Income");
    // Today's rate differs from the one the voucher was recorded at.
    await query(
      `INSERT INTO exchange_rates (company_id, from_currency, to_currency, rate, effective_date)
       VALUES ($1, 'USD', 'CFA', 700, CURRENT_DATE)`,
      [companyId]
    );
    const voucher = (await query(
      `INSERT INTO vouchers (company_id, voucher_type, voucher_number, voucher_date, total_amount, currency, exchange_rate)
       VALUES ($1, 'Receipt', $2, '2025-06-01', 600000, 'CFA', '600') RETURNING id`,
      [companyId, `${CODE}-V`]
    )) as { rows: Array<{ id: number }> };
    await query(
      `INSERT INTO voucher_entries (company_id, voucher_id, ledger_account_id, debit_amount, credit_amount)
       VALUES ($1, $2, $3, 600000, 0), ($1, $2, $4, 0, 600000)`,
      [companyId, voucher.rows[0].id, cash, sales]
    );
  });
}, 60_000);

afterAll(async () => {
  if (!companyId) return;
  await withTriggersSuspended(async (query) => {
    await query(`DELETE FROM voucher_entries WHERE voucher_id IN (SELECT id FROM vouchers WHERE company_id = $1)`, [
      companyId,
    ]);
    await query(`DELETE FROM vouchers WHERE company_id = $1`, [companyId]);
    await query(`DELETE FROM exchange_rates WHERE company_id = $1`, [companyId]);
    await query(`DELETE FROM ledger_accounts WHERE company_id = $1`, [companyId]);
    await query(`DELETE FROM companies WHERE id = $1`, [companyId]);
  });
}, 60_000);

describe("historical currency backfill", () => {
  it("reports without writing, refuses a wrong token and repairs from the voucher's own rate", async () => {
    const dryRun = await backfill();
    expect(dryRun.code, dryRun.out).toBe(0);
    expect(dryRun.out).toContain("[DRY RUN] No changes written.");
    const token = /--apply --confirm (\S+)/.exec(dryRun.out)?.[1];
    expect(token).toBeTruthy();
    expect(await legacyLines()).toEqual([{ transaction_currency: null, native: null, base: null, rate: null }]);

    const wrong = await backfill("--apply", "--confirm", `${token}x`);
    expect(wrong.code).not.toBe(0);
    expect(await legacyLines()).toEqual([{ transaction_currency: null, native: null, base: null, rate: null }]);
    expect((await backfill("--apply")).code).not.toBe(0);

    const applied = await backfill("--apply", "--confirm", defined(token, "token"));
    expect(applied.code, applied.out).toBe(0);
    expect(await legacyLines()).toEqual([
      { transaction_currency: "CFA", native: "600000.000000", base: "1000.000000", rate: "600.0000000000" },
    ]);
  }, 120_000);
});
