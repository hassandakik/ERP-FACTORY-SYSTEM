/**
 * Employee balances and advances must not lose updates:
 * - bulk payroll increments each employee's balance in place, so two lines for
 *   the same employee in one payload both count;
 * - advance repayments lock the advance row, so concurrent repayments each
 *   reduce the remaining balance;
 * - a repayment for another company's advance is refused and changes nothing.
 */
import request from "supertest";
import { describe, it, expect, beforeAll, afterAll } from "vitest";

import { pool } from "../server/db";
import { seedTestData, cleanupTestData, closeTestServer, type TestContext } from "./setup";

const TEST_PREFIX = "fempconc";

let ctx: TestContext;
let agent: ReturnType<typeof request.agent>;
let employeeId: number;
let foreignCompanyId: number;
let foreignEmployeeId: number;

beforeAll(async () => {
  ctx = await seedTestData(TEST_PREFIX);
  await pool.query(`UPDATE companies SET company_type = 'factory' WHERE id = $1`, [ctx.companyId]);
  agent = request.agent(ctx.app);
  const login = await agent.post("/api/auth/login").send({
    username: `${TEST_PREFIX}_testuser`,
    password: "testpassword123",
  });
  if (login.status !== 200) throw new Error(`Login failed: ${login.status}`);
  await agent.post("/api/auth/set-company").send({ companyId: ctx.companyId });

  const employee = await pool.query<{ id: number }>(
    `INSERT INTO employees (company_id, code, first_name, last_name, join_date, current_balance, total_deposits)
     VALUES ($1, $2, 'Own', 'Tester', '2025-01-01', '0', '0') RETURNING id`,
    [ctx.companyId, `${TEST_PREFIX}-E1`]
  );
  employeeId = employee.rows[0].id;
  const company = await pool.query<{ id: number }>(
    `INSERT INTO companies (code, name, company_type, active, base_currency)
     VALUES ($1, $2, 'factory', true, 'USD') RETURNING id`,
    [`${TEST_PREFIX.toUpperCase()}X`, `${TEST_PREFIX}_ForeignCompany`]
  );
  foreignCompanyId = company.rows[0].id;
  const foreign = await pool.query<{ id: number }>(
    `INSERT INTO employees (company_id, code, first_name, last_name, join_date, current_balance, total_deposits)
     VALUES ($1, $2, 'Foreign', 'Tester', '2025-01-01', '0', '0') RETURNING id`,
    [foreignCompanyId, `${TEST_PREFIX}-FX`]
  );
  foreignEmployeeId = foreign.rows[0].id;
}, 120000);

afterAll(async () => {
  await pool.query(`DELETE FROM employee_advance_repayments WHERE company_id = ANY($1::int[])`, [
    [ctx.companyId, foreignCompanyId],
  ]);
  await pool.query(`DELETE FROM employee_advances WHERE company_id = ANY($1::int[])`, [
    [ctx.companyId, foreignCompanyId],
  ]);
  await pool.query(`DELETE FROM employees WHERE id = $1`, [foreignEmployeeId]);
  await pool.query(`DELETE FROM companies WHERE id = $1`, [foreignCompanyId]);
  await cleanupTestData(TEST_PREFIX);
  closeTestServer();
}, 60000);

async function employeeTotals(id: number) {
  const row = await pool.query<{ current_balance: string; total_deposits: string; total_withdrawals: string }>(
    `SELECT current_balance, total_deposits, total_withdrawals FROM employees WHERE id = $1`,
    [id]
  );
  return row.rows[0];
}

describe("bulk payroll balance updates", () => {
  it("counts every line for an employee listed twice in one payload", async () => {
    const before = await employeeTotals(employeeId);
    const response = await agent.post("/api/factory/employees/bulk-payroll").send({
      date: "2026-09-10",
      deposits: [
        { employeeId, amount: "100", deduction: "0" },
        { employeeId, amount: "200", deduction: "25" },
      ],
    });
    expect(response.status, response.text).toBe(200);

    const after = await employeeTotals(employeeId);
    expect(Number(after.current_balance) - Number(before.current_balance)).toBeCloseTo(275, 2);
    expect(Number(after.total_deposits) - Number(before.total_deposits)).toBeCloseTo(300, 2);
    expect(Number(after.total_withdrawals) - Number(before.total_withdrawals)).toBeCloseTo(25, 2);
  });
});

describe("POST /api/factory/employee-advances/:id/repay", () => {
  async function createAdvance(amount: string) {
    const response = await agent
      .post("/api/factory/employee-advances")
      .send({ employeeId, advanceDate: "2026-09-01", cashAccountId: ctx.cashAccountId, amount });
    expect(response.status, response.text).toBe(201);
    return Number(response.body.id);
  }

  it("applies concurrent repayments one after the other", async () => {
    const advanceId = await createAdvance("100");

    const responses = await Promise.all(
      Array.from({ length: 4 }, () =>
        agent
          .post(`/api/factory/employee-advances/${advanceId}/repay`)
          .send({ repaymentDate: "2026-09-05", cashAccountId: ctx.cashAccountId, amount: "20" })
      )
    );
    for (const response of responses) expect(response.status, response.text).toBe(200);

    const advance = await pool.query<{ remaining_balance: string; fully_paid: boolean }>(
      `SELECT remaining_balance, fully_paid FROM employee_advances WHERE id = $1`,
      [advanceId]
    );
    expect(advance.rows[0].remaining_balance).toBe("20.00");
    expect(advance.rows[0].fully_paid).toBe(false);
    const repayments = await pool.query<{ total: string; count: string }>(
      `SELECT COALESCE(SUM(amount), 0)::text AS total, COUNT(*)::text AS count
       FROM employee_advance_repayments WHERE advance_id = $1`,
      [advanceId]
    );
    expect(repayments.rows[0]).toEqual({ total: "80.00", count: "4" });
  });

  it("refuses another company's advance and changes nothing", async () => {
    const foreign = await pool.query<{ id: number }>(
      `INSERT INTO employee_advances (company_id, employee_id, advance_date, amount, remaining_balance, fully_paid)
       VALUES ($1, $2, '2026-09-01', '100', '100', false) RETURNING id`,
      [foreignCompanyId, foreignEmployeeId]
    );
    const foreignAdvanceId = foreign.rows[0].id;

    const response = await agent
      .post(`/api/factory/employee-advances/${foreignAdvanceId}/repay`)
      .send({ repaymentDate: "2026-09-05", cashAccountId: ctx.cashAccountId, amount: "40" });
    expect(response.status).toBe(404);

    const advance = await pool.query<{ remaining_balance: string }>(
      `SELECT remaining_balance FROM employee_advances WHERE id = $1`,
      [foreignAdvanceId]
    );
    expect(advance.rows[0].remaining_balance).toBe("100.00");
    const repayments = await pool.query(`SELECT 1 FROM employee_advance_repayments WHERE advance_id = $1`, [
      foreignAdvanceId,
    ]);
    expect(repayments.rowCount).toBe(0);
  });
});
