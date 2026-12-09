/**
 * POST /api/factory/workers/:id/bulk-repay-advances over HTTP against PostgreSQL.
 *
 * Bulk repayment settles every outstanding manual-repayment advance of one
 * worker. Refusals (foreign cash account, unknown worker, nothing to repay)
 * must write nothing. A repayment without a cash account only records the
 * repayment; with a cash account it also posts a balanced receipt, creating
 * the "Factory Worker Advances" ledger account the first time and reusing it
 * afterwards. Per-advance dates from the preview override the global date.
 */
import request from "supertest";
import { describe, it, expect, beforeAll, afterAll } from "vitest";

import { pool } from "../server/db";
import { seedTestData, cleanupTestData, closeTestServer, type TestContext } from "./setup";

const TEST_PREFIX = "bulkrepay";

let ctx: TestContext;
let agent: ReturnType<typeof request.agent>;
let workerId: number;
let otherCompanyAccountId: number;

const idOf = (result: { rows: { id: number }[] }): number => result.rows[0].id;

async function advance(remaining: string, repaymentType = "manual_repayment", worker = workerId) {
  return idOf(
    await pool.query(
      `INSERT INTO factory_worker_advances (company_id, worker_id, advance_date, amount, remaining_balance, repayment_type)
     VALUES ($1, $2, '2026-06-01', $3, $3, $4) RETURNING id`,
      [ctx.companyId, worker, remaining, repaymentType]
    )
  );
}

async function repaymentsFor(advanceIds: number[]) {
  const result = await pool.query<{
    advance_id: number;
    amount: string;
    repayment_date: string;
    notes: string | null;
    cash_account_id: number | null;
    id: number;
  }>(
    `SELECT id, advance_id, amount, to_char(repayment_date, 'YYYY-MM-DD') AS repayment_date, notes, cash_account_id
       FROM factory_advance_repayments WHERE advance_id = ANY($1::int[]) ORDER BY advance_id`,
    [advanceIds]
  );
  return result.rows;
}

async function countVouchers(): Promise<number> {
  const result = await pool.query<{ n: number }>(`SELECT count(*)::int AS n FROM vouchers WHERE company_id = $1`, [
    ctx.companyId,
  ]);
  return result.rows[0].n;
}

const repay = (worker: number, body: Record<string, unknown>) =>
  agent.post(`/api/factory/workers/${worker}/bulk-repay-advances`).send(body);

beforeAll(async () => {
  ctx = await seedTestData(TEST_PREFIX);
  await pool.query(`UPDATE companies SET company_type = 'factory' WHERE id = $1`, [ctx.companyId]);
  agent = request.agent(ctx.app);
  const login = await agent
    .post("/api/auth/login")
    .send({ username: `${TEST_PREFIX}_testuser`, password: "testpassword123" });
  expect(login.status).toBe(200);
  expect((await agent.post("/api/auth/set-company").send({ companyId: ctx.companyId })).status).toBe(200);
  workerId = idOf(
    await pool.query(`INSERT INTO factory_workers (company_id, full_name) VALUES ($1, $2) RETURNING id`, [
      ctx.companyId,
      `${TEST_PREFIX} Worker`,
    ])
  );
  // A ledger account that belongs to some other company must never be accepted.
  const other = await pool.query<{ id: number; company_id: number }>(
    `SELECT id, company_id FROM ledger_accounts WHERE company_id <> $1 ORDER BY id LIMIT 1`,
    [ctx.companyId]
  );
  otherCompanyAccountId = other.rows[0]?.id ?? 2147480000;
}, 120000);

afterAll(async () => {
  await pool.query(`DELETE FROM factory_daybook_entries WHERE company_id = $1`, [ctx.companyId]);
  await pool.query(`DELETE FROM factory_advance_repayments WHERE company_id = $1`, [ctx.companyId]);
  await pool.query(`DELETE FROM factory_worker_advances WHERE company_id = $1`, [ctx.companyId]);
  await pool.query(`DELETE FROM factory_workers WHERE company_id = $1`, [ctx.companyId]);
  await cleanupTestData(TEST_PREFIX);
  closeTestServer();
}, 60000);

describe("bulk advance repayment refusals", () => {
  it("refuses a cash account from another company and writes nothing", async () => {
    const id = await advance("40.00");
    const res = await repay(workerId, { cashAccountId: otherCompanyAccountId, repaymentDate: "2026-06-10" });
    expect(res.status).toBe(400);
    expect(res.body.message).toBe("Cash account not found");
    expect(await repaymentsFor([id])).toEqual([]);
    await pool.query(`DELETE FROM factory_worker_advances WHERE id = $1`, [id]);
  });

  it("returns 404 for an unknown worker", async () => {
    const res = await repay(2147480000, { repaymentDate: "2026-06-10" });
    expect(res.status).toBe(404);
    expect(res.body.message).toBe("Worker not found");
  });

  it("refuses when only zero-balance or deduction-type advances remain", async () => {
    // remaining_balance is numeric(20,2): a sub-cent balance is stored as 0.00.
    const dust = await advance("0.004");
    const deduction = await advance("30.00", "salary_deduction");
    const res = await repay(workerId, { repaymentDate: "2026-06-10" });
    expect(res.status).toBe(400);
    expect(res.body.message).toBe("No outstanding manual repayment advances found for this worker");
    expect(await repaymentsFor([dust, deduction])).toEqual([]);
    await pool.query(`DELETE FROM factory_worker_advances WHERE id = ANY($1::int[])`, [[dust, deduction]]);
  });
});

describe("bulk advance repayment", () => {
  it("records repayments without a voucher when no cash account is given", async () => {
    const first = await advance("12.345");
    const second = await advance("7.50");
    const vouchersBefore = await countVouchers();

    const res = await repay(workerId, {
      repaymentDate: "2026-06-15",
      notes: "settled in person",
      advances: [{ id: second, repaymentDate: "2026-07-01" }, { id: first }, { id: null, repaymentDate: "2026-08-01" }],
    });
    expect(res.status).toBe(200);
    expect(res.body.count).toBe(2);
    expect(res.body.totalRepaid).toBe(19.85);

    const rows = await repaymentsFor([first, second]);
    expect(rows.map((r) => [r.advance_id, r.amount, r.repayment_date, r.notes, r.cash_account_id])).toEqual([
      [first, "12.35", "2026-06-15", "settled in person", null],
      [second, "7.50", "2026-07-01", "settled in person", null],
    ]);
    const settled = await pool.query(
      `SELECT remaining_balance, fully_paid FROM factory_worker_advances WHERE id = ANY($1::int[])`,
      [[first, second]]
    );
    expect(settled.rows.every((r) => r.fully_paid === true && Number(r.remaining_balance) === 0)).toBe(true);
    expect(await countVouchers()).toBe(vouchersBefore);
  });

  it("posts a balanced receipt and creates the advances account once", async () => {
    await pool.query(`DELETE FROM ledger_accounts WHERE company_id = $1 AND name = 'Factory Worker Advances'`, [
      ctx.companyId,
    ]);
    const first = await advance("25.00");
    const res = await repay(workerId, { cashAccountId: String(ctx.cashAccountId), repaymentDate: "2026-06-20" });
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ count: 1, totalRepaid: 25 });

    const accounts = await pool.query<{ id: number; account_type: string }>(
      `SELECT id, account_type FROM ledger_accounts WHERE company_id = $1 AND name = 'Factory Worker Advances'`,
      [ctx.companyId]
    );
    expect(accounts.rows).toHaveLength(1);
    expect(accounts.rows[0].account_type).toBe("Asset");
    const advancesAccountId = accounts.rows[0].id;

    const [repayment] = await repaymentsFor([first]);
    expect(repayment.cash_account_id).toBe(ctx.cashAccountId);
    const entries = await pool.query<{ ledger_account_id: number; debit_amount: string; credit_amount: string }>(
      `SELECT e.ledger_account_id, e.debit_amount, e.credit_amount
         FROM vouchers v JOIN voucher_entries e ON e.voucher_id = v.id
        WHERE v.company_id = $1 AND v.voucher_number = $2 AND v.voucher_type = 'Receipt' ORDER BY e.debit_amount DESC`,
      [ctx.companyId, `RECEIPT-REPAY-${repayment.id}-1`]
    );
    expect(entries.rows.map((e) => [e.ledger_account_id, Number(e.debit_amount), Number(e.credit_amount)])).toEqual([
      [ctx.cashAccountId, 25, 0],
      [advancesAccountId, 0, 25],
    ]);

    // A second repayment reuses the account instead of creating another.
    await advance("5.00");
    const again = await repay(workerId, { companyId: ctx.companyId, cashAccountId: ctx.cashAccountId });
    expect(again.status).toBe(200);
    expect(again.body.count).toBe(1);
    const after = await pool.query(
      `SELECT count(*)::int AS n FROM ledger_accounts WHERE company_id = $1 AND name = 'Factory Worker Advances'`,
      [ctx.companyId]
    );
    expect(after.rows[0].n).toBe(1);
  });
});
