/**
 * Shared fixture for tests/factory-imports-rates.test.ts (Phase 19 C): the
 * seeded factory company, a second company, a supplier and a charge account,
 * plus the helpers the cases use. Importing it registers the beforeAll seed;
 * the test file keeps its own afterAll cleanup. The exported bindings are
 * live, so the test file sees the values beforeAll assigns.
 */
import request from "supertest";
import { beforeAll, expect } from "vitest";

import { pool } from "../../server/db";
import { runWithDatabaseMaintenanceScope } from "../../server/services/security/databaseScopeRuntimeContext";
import { seedTestData, type TestContext } from "../setup";

export const PREFIX = "p19c";

export let ctx: TestContext;
export let agent: request.SuperAgentTest;
export let companyB: number;
export const ids: Record<string, number> = {};

export const asMaintenance = <T>(work: () => Promise<T>) => runWithDatabaseMaintenanceScope("phase19c-test", work);

export async function insertId(text: string, params: unknown[]): Promise<number> {
  const { rows } = await pool.query<{ id: number }>(text, params);
  return rows[0].id;
}

export async function setCutover(companyId: number, effectiveFrom: string | null) {
  await pool.query(`DELETE FROM gl_inventory_cutovers WHERE company_id = $1`, [companyId]);
  if (effectiveFrom) {
    await pool.query(
      `INSERT INTO gl_inventory_cutovers (company_id, effective_from, opening_plan, applied_by)
       VALUES ($1, $2, '{}'::jsonb, 'test')`,
      [companyId, effectiveFrom]
    );
  }
}

export async function asRole<T>(role: string, work: (roleAgent: request.SuperAgentTest) => Promise<T>): Promise<T> {
  await pool.query(`UPDATE user_company_roles SET role = $3 WHERE user_id = $1 AND company_id = $2`, [
    ctx.userId,
    ctx.companyId,
    role,
  ]);
  try {
    const roleAgent = request.agent(ctx.app);
    await roleAgent.post("/api/auth/login").send({ username: `${PREFIX}_testuser`, password: "testpassword123" });
    await roleAgent.post("/api/auth/set-company").send({ companyId: ctx.companyId });
    return await work(roleAgent);
  } finally {
    await pool.query(`UPDATE user_company_roles SET role = 'Admin' WHERE user_id = $1 AND company_id = $2`, [
      ctx.userId,
      ctx.companyId,
    ]);
  }
}

export async function bale(status: string, ref: string): Promise<number> {
  return insertId(
    `INSERT INTO factory_bales (company_id, bale_code, reference_number, weight_kg, cost_per_kg, total_cost, status)
     VALUES ($1, 'P19C', $2, 50, 2, 100, $3) RETURNING id`,
    [ctx.companyId, ref, status]
  );
}

export async function baleStatus(id: number): Promise<{ status: string; deleted: boolean }> {
  const { rows } = await pool.query(`SELECT status, deleted_at FROM factory_bales WHERE id = $1`, [id]);
  return { status: rows[0].status, deleted: rows[0].deleted_at !== null };
}

export async function auditCount(tableName: string, recordId: number): Promise<number> {
  const { rows } = await pool.query(
    `SELECT COUNT(*)::int AS n FROM audit_log WHERE company_id = $1 AND table_name = $2 AND record_id = $3`,
    [ctx.companyId, tableName, recordId]
  );
  return rows[0].n;
}

export async function excel(rows: unknown[][]): Promise<Buffer> {
  const ExcelJS = (await import("exceljs")).default;
  const workbook = new ExcelJS.Workbook();
  const sheet = workbook.addWorksheet("Sheet1");
  for (const row of rows) sheet.addRow(row);
  return Buffer.from(await workbook.xlsx.writeBuffer());
}

beforeAll(async () => {
  ctx = await seedTestData(PREFIX);
  await pool.query(`UPDATE companies SET company_type = 'factory' WHERE id = $1`, [ctx.companyId]);
  agent = request.agent(ctx.app);
  expect(
    (await agent.post("/api/auth/login").send({ username: `${PREFIX}_testuser`, password: "testpassword123" })).status
  ).toBe(200);
  expect((await agent.post("/api/auth/set-company").send({ companyId: ctx.companyId })).status).toBe(200);

  companyB = await insertId(
    `INSERT INTO companies (code, name, company_type, base_currency) VALUES ($1, $2, 'factory', 'USD') RETURNING id`,
    [`${PREFIX.toUpperCase()}B${ctx.companyId}`.slice(0, 20), `${PREFIX} company B`]
  );
  ids.SUPPLIER = await insertId(
    `INSERT INTO factory_suppliers (company_id, name, is_active) VALUES ($1, $2, true) RETURNING id`,
    [ctx.companyId, `${PREFIX} supplier`]
  );
  ids.CHARGE_ACCOUNT = await insertId(
    `INSERT INTO ledger_accounts (company_id, code, name, account_type, opening_balance, opening_balance_side)
     VALUES ($1, $2, $3, 'Expense', 0, 'Dr') RETURNING id`,
    [ctx.companyId, `${PREFIX}-CHG-${ctx.companyId}`, `${PREFIX} charge`]
  );
}, 120_000);
