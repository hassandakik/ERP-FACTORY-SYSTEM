/**
 * POST /api/factory/repair-orphaned-vouchers over HTTP against PostgreSQL.
 *
 * The repair retires payroll, advance, repayment and payroll-generation
 * vouchers whose source row no longer backs them, and must leave every voucher
 * that still has a live source untouched:
 *   - PAYMENT-PAY-{id}: kept only while the payroll is PAID;
 *   - PAYMENT-ADV-{id}: kept only while the advance exists;
 *   - REPAY-SAL-{id} / RECEIPT-REPAY-{id}: kept only while the repayment exists;
 *   - PAYROLL-GEN-*: kept while a payroll exists for its period;
 *   - numbers that cannot be parsed are orphans by definition.
 * A second run finds nothing left to retire, and non-admin roles are refused
 * before anything is read or written.
 */
import express, { type RequestHandler } from "express";
import request from "supertest";
import { describe, it, expect, beforeAll, afterAll, vi } from "vitest";

import { pool } from "../server/db";
import { registerOrphanedVoucherRepairRoutes } from "../server/routes/payroll/worker-statement/repair";
import { seedTestData, cleanupTestData, closeTestServer, type TestContext } from "./setup";

const TEST_PREFIX = "orphanrepair";
const ROUTE = "/api/factory/repair-orphaned-vouchers";

let ctx: TestContext;
let agent: ReturnType<typeof request.agent>;
let workerId: number;

const idOf = (result: { rows: { id: number }[] }): number => result.rows[0].id;

async function voucher(voucherNumber: string, voucherDate = "2026-05-01", description: string | null = null) {
  return idOf(
    await pool.query(
      `INSERT INTO vouchers (company_id, voucher_number, voucher_type, voucher_date, total_amount, currency, description)
     VALUES ($1, $2, 'Payment', $3, '10.00', 'USD', $4) RETURNING id`,
      [ctx.companyId, voucherNumber, voucherDate, description]
    )
  );
}

async function payroll(status: string, periodStart: string, periodEnd: string) {
  return idOf(
    await pool.query(
      `INSERT INTO factory_payrolls (company_id, worker_id, period_start, period_end, status)
     VALUES ($1, $2, $3, $4, $5) RETURNING id`,
      [ctx.companyId, workerId, periodStart, periodEnd, status]
    )
  );
}

async function liveVoucherIds(ids: number[]): Promise<number[]> {
  const result = await pool.query<{ id: number }>(
    `SELECT id FROM vouchers WHERE company_id = $1 AND id = ANY($2::int[]) AND deleted_at IS NULL ORDER BY id`,
    [ctx.companyId, ids]
  );
  return result.rows.map((row) => row.id);
}

async function login(username = `${TEST_PREFIX}_testuser`): Promise<ReturnType<typeof request.agent>> {
  const next = request.agent(ctx.app);
  const res = await next.post("/api/auth/login").send({ username, password: "testpassword123" });
  expect(res.status).toBe(200);
  return next;
}

/**
 * The route's own handler with a given session. requireAuth refuses a session
 * without a company or role first, so the handler's own checks are only
 * reachable without it.
 */
function handlerWith(session: Record<string, unknown>) {
  const routes = express();
  const post = vi.spyOn(routes, "post");
  registerOrphanedVoucherRepairRoutes(routes);
  const handler = post.mock.calls[0].at(-1) as RequestHandler;

  const app = express();
  app.use(express.json());
  app.use((req, _res, next) => {
    Object.assign(req, { session });
    next();
  });
  app.post(ROUTE, handler);
  return request(app);
}

beforeAll(async () => {
  ctx = await seedTestData(TEST_PREFIX);
  await pool.query(`UPDATE companies SET company_type = 'factory' WHERE id = $1`, [ctx.companyId]);
  agent = await login();
  expect((await agent.post("/api/auth/set-company").send({ companyId: ctx.companyId })).status).toBe(200);
  workerId = idOf(
    await pool.query(`INSERT INTO factory_workers (company_id, full_name) VALUES ($1, $2) RETURNING id`, [
      ctx.companyId,
      `${TEST_PREFIX} Worker`,
    ])
  );
}, 120000);

afterAll(async () => {
  await pool.query(`DELETE FROM users WHERE username = $1`, [`${TEST_PREFIX}_nocompany`]);
  await pool.query(`DELETE FROM factory_advance_repayments WHERE company_id = $1`, [ctx.companyId]);
  await pool.query(`DELETE FROM factory_worker_advances WHERE company_id = $1`, [ctx.companyId]);
  await pool.query(`DELETE FROM factory_payrolls WHERE company_id = $1`, [ctx.companyId]);
  await pool.query(`DELETE FROM factory_workers WHERE company_id = $1`, [ctx.companyId]);
  await cleanupTestData(TEST_PREFIX);
  closeTestServer();
}, 60000);

describe("orphaned payroll voucher repair", () => {
  it("retires only vouchers whose payroll, advance, repayment or period is gone", async () => {
    const paid = await payroll("PAID", "2026-04-01", "2026-04-30");
    const draft = await payroll("DRAFT", "2026-03-01", "2026-03-31");
    const advance = idOf(
      await pool.query(
        `INSERT INTO factory_worker_advances (company_id, worker_id, advance_date, amount, remaining_balance)
       VALUES ($1, $2, '2026-04-02', '50.00', '25.00') RETURNING id`,
        [ctx.companyId, workerId]
      )
    );
    const repayment = idOf(
      await pool.query(
        `INSERT INTO factory_advance_repayments (company_id, advance_id, worker_id, repayment_date, amount)
       VALUES ($1, $2, $3, '2026-04-10', '25.00') RETURNING id`,
        [ctx.companyId, advance, workerId]
      )
    );

    const keep = [
      await voucher(`PAYMENT-PAY-${paid}-1`),
      await voucher(`PAYMENT-ADV-${advance}-1`),
      await voucher(`REPAY-SAL-${repayment}-1`),
      // Period named in the description must match the payroll's end date.
      await voucher("PAYROLL-GEN-1001", "2026-04-01", "Payroll expense: 1 workers (2026-04-01 – 2026-04-30)"),
      // No parsable period: the start date alone must match.
      await voucher("PAYROLL-GEN-1002", "2026-03-01", "Payroll expense without a period"),
    ];
    const payOrphans = [
      await voucher(`PAYMENT-PAY-${draft}-1`),
      await voucher("PAYMENT-PAY-2147480000-1"),
      await voucher("PAYMENT-PAY-abc-1"),
    ];
    const advOrphans = [await voucher("PAYMENT-ADV-2147480000-1"), await voucher("PAYMENT-ADV-xyz-1")];
    const otherOrphans = [
      await voucher("RECEIPT-REPAY-2147480000-1"),
      await voucher("REPAY-SAL-unparsable"),
      await voucher("PAYROLL-GEN-1003", "2026-01-01", "Payroll expense: 1 workers (2026-01-01 – 2026-01-31)"),
      // The start date matches a payroll but the period end does not.
      await voucher("PAYROLL-GEN-1004", "2026-04-01", "Payroll expense: 1 workers (2026-04-01 – 2026-04-15)"),
    ];

    const res = await agent.post(ROUTE).send({});
    expect(res.status).toBe(200);
    expect(res.body).toEqual({
      message: "Ledger repair complete",
      deletedPayrollVouchers: 3,
      deletedAdvanceVouchers: 2,
      total: 5,
    });

    expect(await liveVoucherIds(keep)).toEqual([...keep].sort((a, b) => a - b));
    expect(await liveVoucherIds([...payOrphans, ...advOrphans, ...otherOrphans])).toEqual([]);

    const retired = await pool.query<{ voucher_number: string; original_voucher_number: string }>(
      `SELECT voucher_number, original_voucher_number FROM vouchers WHERE id = $1`,
      [payOrphans[0]]
    );
    expect(retired.rows[0].original_voucher_number).toBe(`PAYMENT-PAY-${draft}-1`);
    expect(retired.rows[0].voucher_number).not.toBe(`PAYMENT-PAY-${draft}-1`);
  });

  it("finds nothing to retire on a second run and leaves live vouchers alone", async () => {
    const before = await pool.query(
      `SELECT count(*)::int AS n FROM vouchers WHERE company_id = $1 AND deleted_at IS NULL`,
      [ctx.companyId]
    );
    const res = await agent.post(ROUTE).send({ companyId: ctx.companyId });
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ deletedPayrollVouchers: 0, deletedAdvanceVouchers: 0, total: 0 });
    const after = await pool.query(
      `SELECT count(*)::int AS n FROM vouchers WHERE company_id = $1 AND deleted_at IS NULL`,
      [ctx.companyId]
    );
    expect(after.rows[0].n).toBe(before.rows[0].n);
  });

  it("refuses a session with no company (and so no role) and changes nothing", async () => {
    const orphan = await voucher("PAYMENT-ADV-nocompany-1");
    // A user with no company role has no company in the session after login.
    await pool.query(
      `INSERT INTO users (username, password) SELECT $1, password FROM users WHERE id = $2 ON CONFLICT DO NOTHING`,
      [`${TEST_PREFIX}_nocompany`, ctx.userId]
    );
    const noCompany = await login(`${TEST_PREFIX}_nocompany`);
    const res = await noCompany.post(ROUTE).send({});
    expect(res.status).toBe(403);
    expect(await liveVoucherIds([orphan])).toEqual([orphan]);
  });

  it("refuses roles other than Admin, Owner or Developer before touching vouchers", async () => {
    const orphan = await voucher("PAYMENT-PAY-norole-1");
    await pool.query(`UPDATE user_company_roles SET role = 'Accountant' WHERE user_id = $1 AND company_id = $2`, [
      ctx.userId,
      ctx.companyId,
    ]);
    try {
      const accountant = await login();
      await accountant.post("/api/auth/set-company").send({ companyId: ctx.companyId });
      const res = await accountant.post(ROUTE).send({});
      expect(res.status).toBe(403);
      expect(await liveVoucherIds([orphan])).toEqual([orphan]);
    } finally {
      await pool.query(`UPDATE user_company_roles SET role = 'Admin' WHERE user_id = $1 AND company_id = $2`, [
        ctx.userId,
        ctx.companyId,
      ]);
    }
  });

  it("checks role and company itself, and answers an error when the repair fails", async () => {
    const orphan = await voucher("PAYMENT-ADV-handler-1");
    const session = { userId: ctx.userId, currentRole: "Admin", currentCompanyId: ctx.companyId };

    const noRole = await handlerWith({ ...session, currentRole: undefined })
      .post(ROUTE)
      .send({});
    expect(noRole.status).toBe(403);
    expect(noRole.body.message).toBe("Only Admin, Owner, or Developer can run ledger repair");

    const noCompany = await handlerWith({ ...session, currentCompanyId: undefined })
      .post(ROUTE)
      .send({});
    expect(noCompany.status).toBe(400);
    expect(noCompany.body.message).toBe("No company selected");

    const failed = await handlerWith(session).post(ROUTE).send({ companyId: "not-a-company" });
    expect(failed.status).toBeGreaterThanOrEqual(400);
    expect(failed.body).not.toHaveProperty("total");

    expect(await liveVoucherIds([orphan])).toEqual([orphan]);
  });
});
