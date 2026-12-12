/**
 * Shared fixture for the Phase 19 (C) factory suites (tests/factory-imports-rates.test.ts and
 * tests/factory-rates-transfer-legs.test.ts): a factory company with a logged-in Admin agent,
 * a second company B, a supplier and a charge account, all removed afterwards.
 */
import request from "supertest";
import { afterAll, beforeAll, expect } from "vitest";

import { pool } from "../../server/db";
import { deleteAuditLogRowsForTests } from "./auditLogCleanup";
import { withFixtureTransaction } from "./voucherFixtureTransaction";
import { cleanupTestData, closeTestServer, seedTestData, type TestContext } from "../setup";

export interface FactoryImportsRatesFixture {
  ctx: TestContext;
  agent: ReturnType<typeof request.agent>;
  companyB: number;
  ids: Record<string, number>;
}

export async function insertId(text: string, params: unknown[]): Promise<number> {
  const { rows } = await pool.query<{ id: number }>(text, params);
  return rows[0].id;
}

export async function excel(rows: unknown[][]): Promise<Buffer> {
  const ExcelJS = (await import("exceljs")).default;
  const workbook = new ExcelJS.Workbook();
  const sheet = workbook.addWorksheet("Sheet1");
  for (const row of rows) sheet.addRow(row);
  return Buffer.from(await workbook.xlsx.writeBuffer());
}

/** Registers the suite's beforeAll/afterAll; the returned object is filled in by beforeAll. */
export function setupFactoryImportsRatesFixture(prefix: string): FactoryImportsRatesFixture {
  const f = { ids: {} } as FactoryImportsRatesFixture;
  beforeAll(async () => {
    f.ctx = await seedTestData(prefix);
    await pool.query(`UPDATE companies SET company_type = 'factory' WHERE id = $1`, [f.ctx.companyId]);
    f.agent = request.agent(f.ctx.app);
    expect(
      (await f.agent.post("/api/auth/login").send({ username: `${prefix}_testuser`, password: "testpassword123" }))
        .status
    ).toBe(200);
    expect((await f.agent.post("/api/auth/set-company").send({ companyId: f.ctx.companyId })).status).toBe(200);

    f.companyB = await insertId(
      `INSERT INTO companies (code, name, company_type, base_currency) VALUES ($1, $2, 'factory', 'USD') RETURNING id`,
      [`${prefix.toUpperCase()}B${f.ctx.companyId}`.slice(0, 20), `${prefix} company B`]
    );
    f.ids.SUPPLIER = await insertId(
      `INSERT INTO factory_suppliers (company_id, name, is_active) VALUES ($1, $2, true) RETURNING id`,
      [f.ctx.companyId, `${prefix} supplier`]
    );
    f.ids.CHARGE_ACCOUNT = await insertId(
      `INSERT INTO ledger_accounts (company_id, code, name, account_type, opening_balance, opening_balance_side)
       VALUES ($1, $2, $3, 'Expense', 0, 'Dr') RETURNING id`,
      [f.ctx.companyId, `${prefix}-CHG-${f.ctx.companyId}`, `${prefix} charge`]
    );
  }, 120_000);

  afterAll(async () => {
    for (const id of [f.ctx.companyId, f.companyB]) {
      await pool.query(`DELETE FROM gl_inventory_cutovers WHERE company_id = $1`, [id]);
      await pool.query(`DELETE FROM inter_company_transfers WHERE from_company_id = $1 OR to_company_id = $1`, [id]);
      for (const table of [
        "factory_daybook_entries",
        "factory_bales",
        "factory_bale_import_batches",
        "factory_bale_sequences",
        "factory_raw_material_adjustments",
        "factory_raw_stock",
        "factory_container_other_charges",
        "factory_mix_batches",
        "factory_fx_rates",
      ]) {
        await pool.query(`DELETE FROM ${table} WHERE company_id = $1`, [id]);
      }
      await withFixtureTransaction(async (client) => {
        await client.query(
          `DELETE FROM voucher_entries WHERE voucher_id IN (SELECT id FROM vouchers WHERE company_id = $1)`,
          [id]
        );
        await client.query(`DELETE FROM vouchers WHERE company_id = $1`, [id]);
      });
      // Container receipts reference their container, so they go first.
      await pool.query(
        `DELETE FROM factory_container_receipts WHERE container_id IN (SELECT id FROM factory_containers WHERE company_id = $1)`,
        [id]
      );
      await pool.query(`DELETE FROM factory_containers WHERE company_id = $1`, [id]);
      await pool.query(`DELETE FROM factory_bale_products WHERE company_id = $1`, [id]);
      await pool.query(`DELETE FROM factory_suppliers WHERE company_id = $1`, [id]);
      await pool.query(`DELETE FROM inventory_valuation_overrides WHERE company_id = $1`, [id]);
      await pool.query(`DELETE FROM user_company_roles WHERE company_id = $1`, [id]);
      await deleteAuditLogRowsForTests(pool, "company_id = $1", [id]);
    }
    await pool.query(`DELETE FROM ledger_accounts WHERE company_id = $1`, [f.companyB]);
    await cleanupTestData(prefix);
    closeTestServer();
  }, 120_000);
  return f;
}
