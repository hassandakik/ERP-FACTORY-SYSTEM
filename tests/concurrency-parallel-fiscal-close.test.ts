/**
 * Parallel fiscal-period close against PostgreSQL (POST /api/fiscal-period/close).
 *
 * closeFiscalPeriod (server/storage/accounting/fiscal-periods.ts) takes the
 * exclusive per-company advisory lock; voucher writes take the shared side
 * through the closed-period guard (server/services/accounting/closedPeriodGuard.ts).
 * These tests race real HTTP requests to prove the invariants that lock exists for:
 *
 *   - two (or more) identical closes in flight: exactly one closes, the rest are
 *     refused, and the books hold one closure row and one closing journal;
 *   - closes of consecutive periods in flight: the periods stay contiguous, no
 *     gap and no double close, whatever order the database grants the lock;
 *   - a posting still in flight when the close starts: the close waits for it
 *     and closes it with the period;
 *   - postings racing a close into the same period: each posting either lands
 *     before the close (and is moved to retained earnings by it) or is refused
 *     as a closed-period write; no Income/Expense balance is left in a closed
 *     period.
 */
import request from "supertest";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { db, pool } from "../server/db";
import * as schema from "../shared/schema";
import { cleanupTestData, closeTestServer, seedTestData, type TestContext } from "./setup";
import { defined } from "@shared/defined";

const TEST_PREFIX = "concfclose";

let ctx: TestContext;
let agent: ReturnType<typeof request.agent>;
let retainedId = 0;
let rentId = 0;
let seq = 0;

async function account(code: string, name: string, accountType: string, side = "Dr") {
  const [row] = await db
    .insert(schema.ledgerAccounts)
    .values({
      companyId: ctx.companyId,
      code: `${TEST_PREFIX}_${code}`,
      name,
      accountType,
      openingBalance: "0",
      openingBalanceSide: side,
    })
    .returning();
  return row.id;
}

function post(date: string, debitAccountId: number, creditAccountId: number, amount: string) {
  seq += 1;
  return agent.post("/api/vouchers/with-entries").send({
    voucher: { voucherNumber: `${TEST_PREFIX}-V${seq}`, voucherType: "Journal", voucherDate: date },
    entries: [
      { ledgerAccountId: debitAccountId, debitAmount: amount, creditAmount: "0" },
      { ledgerAccountId: creditAccountId, debitAmount: "0", creditAmount: amount },
    ],
  });
}

function close(periodStartDate: string, periodEndDate: string) {
  return agent.post("/api/fiscal-period/close").send({
    periodStartDate,
    periodEndDate,
    retainedEarningsAccountId: retainedId,
  });
}

async function closuresEnding(periodEndDate: string): Promise<number> {
  const { rows } = await pool.query(
    `SELECT COUNT(*)::int AS n FROM fiscal_period_closures WHERE company_id = $1 AND period_end_date = $2`,
    [ctx.companyId, periodEndDate]
  );
  return rows[0].n;
}

async function closingJournals(periodEndDate: string): Promise<number> {
  const { rows } = await pool.query(
    `SELECT COUNT(*)::int AS n FROM vouchers
      WHERE company_id = $1 AND voucher_number LIKE $2 AND deleted_at IS NULL`,
    [ctx.companyId, `FISCAL-CLOSE-${periodEndDate}-%`]
  );
  return rows[0].n;
}

/** Debit-positive balance of an account through a date, every live voucher included. */
async function balanceThrough(accountId: number, date: string): Promise<string> {
  const { rows } = await pool.query(
    `SELECT COALESCE(SUM(ve.debit_amount - ve.credit_amount), 0)::numeric(20,2)::text AS balance
       FROM voucher_entries ve JOIN vouchers v ON v.id = ve.voucher_id
      WHERE v.company_id = $1 AND ve.ledger_account_id = $2 AND v.deleted_at IS NULL
        AND v.optional = false AND COALESCE(v.effective_date, v.voucher_date) <= $3::date`,
    [ctx.companyId, accountId, date]
  );
  return rows[0].balance;
}

async function closedPeriods(): Promise<Array<{ start: string; end: string }>> {
  const { rows } = await pool.query(
    `SELECT period_start_date::text AS start, period_end_date::text AS "end"
       FROM fiscal_period_closures WHERE company_id = $1 AND status = 'CLOSED'
      ORDER BY period_end_date`,
    [ctx.companyId]
  );
  return rows;
}

function nextDay(iso: string): string {
  const date = new Date(`${iso}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() + 1);
  return date.toISOString().slice(0, 10);
}

beforeAll(async () => {
  ctx = await seedTestData(TEST_PREFIX);
  agent = request.agent(ctx.app);
  expect(
    (await agent.post("/api/auth/login").send({ username: `${TEST_PREFIX}_testuser`, password: "testpassword123" }))
      .status
  ).toBe(200);
  expect((await agent.post("/api/auth/set-company").send({ companyId: ctx.companyId })).status).toBe(200);

  retainedId = await account("RE", "Retained Earnings", "Equity", "Cr");
  rentId = await account("RENT", "Rent Expense", "Expense");

  expect((await post("2026-01-05", ctx.cashAccountId, ctx.salesAccountId, "250.00")).status).toBe(200);
  expect((await post("2026-01-06", rentId, ctx.cashAccountId, "100.00")).status).toBe(200);
  expect((await post("2026-02-05", ctx.cashAccountId, ctx.salesAccountId, "70.00")).status).toBe(200);
  expect((await post("2026-03-05", rentId, ctx.cashAccountId, "30.00")).status).toBe(200);
}, 120_000);

afterAll(async () => {
  await cleanupTestData(TEST_PREFIX);
  closeTestServer();
}, 60_000);

describe("parallel fiscal period close", () => {
  it("closes a period exactly once when the same close is submitted in parallel", async () => {
    const responses = await Promise.all(Array.from({ length: 4 }, () => close("2026-01-01", "2026-01-31")));
    const statuses = responses.map((response) => response.status).sort();
    expect(statuses).toEqual([200, 409, 409, 409]);
    for (const refused of responses.filter((response) => response.status === 409)) {
      expect(refused.body.message).toContain("already been closed");
    }

    const winner = defined(
      responses.find((response) => response.status === 200),
      "responses entry with status === 200"
    );
    expect(winner.body.totalIncome).toBe("250.00");
    expect(winner.body.totalExpense).toBe("100.00");
    expect(winner.body.netIncome).toBe("150.00");

    expect(await closuresEnding("2026-01-31")).toBe(1);
    expect(await closingJournals("2026-01-31")).toBe(1);
    // One closing journal: the period is zeroed once, not twice.
    expect(await balanceThrough(ctx.salesAccountId, "2026-01-31")).toBe("0.00");
    expect(await balanceThrough(rentId, "2026-01-31")).toBe("0.00");
    expect(await balanceThrough(retainedId, "2026-01-31")).toBe("-150.00");
  }, 60_000);

  it("keeps closed periods contiguous when consecutive closes race", async () => {
    // March is only valid once February is closed. Whichever the database runs
    // first, February must close and March may close only after it.
    const [february, march] = await Promise.all([close("2026-02-01", "2026-02-28"), close("2026-03-01", "2026-03-31")]);
    expect(february.status).toBe(200);
    expect([200, 400]).toContain(march.status);
    if (march.status === 400) expect(march.body.message).toContain("2026-02-01");

    const periods = await closedPeriods();
    expect(periods[0]).toEqual({ start: "2026-01-01", end: "2026-01-31" });
    for (let i = 1; i < periods.length; i += 1) {
      expect(periods[i].start).toBe(nextDay(periods[i - 1].end));
    }
    expect(await closuresEnding("2026-02-28")).toBe(1);
    expect(await closingJournals("2026-02-28")).toBe(1);
    expect(await closuresEnding("2026-03-31")).toBe(march.status === 200 ? 1 : 0);
    expect(await balanceThrough(ctx.salesAccountId, "2026-02-28")).toBe("0.00");

    if (march.status === 400) expect((await close("2026-03-01", "2026-03-31")).status).toBe(200);
    expect(await closuresEnding("2026-03-31")).toBe(1);
    expect(await balanceThrough(rentId, "2026-03-31")).toBe("0.00");
  }, 60_000);

  it("waits for a posting already in flight and closes it with the period", async () => {
    // A posting transaction holds the shared closed-period lock (taken by the
    // voucher triggers) and is still open when the close arrives. The close
    // must wait for it rather than total April without it.
    const writer = await pool.connect();
    let pending: Promise<request.Response> | undefined;
    try {
      await writer.query("BEGIN");
      const {
        rows: [voucher],
      } = await writer.query(
        `INSERT INTO vouchers (company_id, voucher_number, voucher_type, voucher_date, total_amount)
         VALUES ($1, $2, 'Journal', '2026-04-10', '9.00') RETURNING id`,
        [ctx.companyId, `${TEST_PREFIX}-INFLIGHT`]
      );
      await writer.query(
        `INSERT INTO voucher_entries (voucher_id, ledger_account_id, debit_amount, credit_amount)
         VALUES ($1, $2, '9.00', '0'), ($1, $3, '0', '9.00')`,
        [voucher.id, rentId, ctx.cashAccountId]
      );

      let settled = false;
      pending = close("2026-04-01", "2026-04-30").then((response) => {
        settled = true;
        return response;
      });
      // The close is parked on the company's exclusive advisory lock.
      const deadline = Date.now() + 10_000;
      for (;;) {
        const { rows } = await pool.query(
          `SELECT COUNT(*)::int AS n FROM pg_locks
            WHERE locktype = 'advisory' AND NOT granted AND classid = $1 AND objid = $2`,
          [74_122, ctx.companyId]
        );
        if (rows[0].n > 0) break;
        if (Date.now() > deadline) throw new Error("the close never waited on the closed-period lock");
        await new Promise((resolve) => setTimeout(resolve, 25));
      }
      expect(settled).toBe(false);
      await writer.query("COMMIT");
    } catch (error) {
      await writer.query("ROLLBACK").catch(() => undefined);
      throw error;
    } finally {
      writer.release();
    }

    const closed = await defined(pending, "pending");
    expect(closed.status).toBe(200);
    expect(closed.body.totalExpense).toBe("9.00");
    expect(await balanceThrough(rentId, "2026-04-30")).toBe("0.00");
    expect(await closingJournals("2026-04-30")).toBe(1);
    // After the close every write into April is refused.
    expect((await post("2026-04-15", rentId, ctx.cashAccountId, "1.00")).status).toBe(409);
  }, 60_000);

  it("never leaves a racing posting stranded in the period being closed", async () => {
    // Postings into May race May's close: each either lands first and is
    // closed with the period, or arrives after the lock and is refused.
    const writes = Array.from({ length: 6 }, (_, i) => post("2026-05-10", rentId, ctx.cashAccountId, `${i + 1}.00`));
    const [closeResponse, ...postings] = await Promise.all([close("2026-05-01", "2026-05-31"), ...writes]);

    expect(closeResponse.status).toBe(200);
    for (const posting of postings) expect([200, 409]).toContain(posting.status);
    const landed = postings
      .map((posting, i) => (posting.status === 200 ? i + 1 : 0))
      .reduce((sum, amount) => sum + amount, 0);
    // The close moved exactly what had landed, and nothing landed after it.
    expect(closeResponse.body.totalExpense).toBe(landed.toFixed(2));
    expect(await balanceThrough(rentId, "2026-05-31")).toBe("0.00");
    expect(await closingJournals("2026-05-31")).toBe(1);
  }, 60_000);
});
