/**
 * HTTP layer of the Production Targets bonus payments, daily
 * (server/routes/factory/factoryTargetBonusPaymentRoutes.ts) and weekly
 * (server/routes/factory/staff-tracking/productionTargetBonusWeeklyPaymentRoutes.ts), one
 * rolled-back transaction per test.
 *
 * Pinned: only Admins/Owners see payment accounts or post; ranges are checked
 * before any query; a payment posts once (201) and a retry replays (200,
 * X-Idempotent-Replay); a reversal needs an explicit confirm, posts once and
 * replays; service and database refusals come back as 4xx with no voucher or
 * claim written.
 */
import { describe, expect, it } from "vitest";

import { withFactoryWorld, type FactoryWorld } from "./helpers/rolledBackFactoryApp";
import { createBonusWorld, type BonusWorld } from "./helpers/productionBonusFixture";
import { weeklyBonusReviewToken } from "../server/services/factory/weeklyBonusReviewSnapshot";

const DAILY = "/api/factory/staff-tracking/production-bonuses";
const WEEKLY = "/api/factory/production-target-bonuses/weekly-payments";
const DAY = "2026-01-06";
const WEEK = "2026-02-02";

const counts = async (b: BonusWorld) => {
  const [row] = await b.q<{ vouchers: string; daily: string; weekly: string }>(
    `SELECT (SELECT COUNT(*) FROM vouchers WHERE company_id = $1 AND deleted_at IS NULL)::text AS vouchers,
            (SELECT COUNT(*) FROM factory_target_bonus_payments WHERE company_id = $1)::text AS daily,
            (SELECT COUNT(*) FROM factory_target_bonus_weekly_payments WHERE company_id = $1)::text AS weekly`,
    [b.companyId]
  );
  return row;
};

async function dailyWorld(w: FactoryWorld) {
  const b = await createBonusWorld(w.client, w.companyId);
  const worker = await b.worker("Daily Payee");
  await b.rate("company", "1");
  await b.day(DAY, worker, 5, 7);
  await b.review(DAY, worker, { amount: "2.00" });
  const pay = (overrides: Record<string, unknown> = {}, agent = w.agent) =>
    agent.post(`${DAILY}/pay`).send({
      confirm: true,
      currency: "USD",
      paymentDate: "2026-01-08",
      cashAccountId: b.cashId,
      selections: [{ date: DAY, workerId: worker, expectedAmount: "2.00" }],
      ...overrides,
    });
  return { b, worker, pay };
}

async function weeklyWorld(w: FactoryWorld) {
  const b = await createBonusWorld(w.client, w.companyId);
  const worker = await b.worker("Weekly Payee");
  const methodId = await b.weeklyMethod(WEEK, "weekly_flat", "30");
  const snapshot = {
    companyId: b.companyId,
    workerId: worker,
    weekStart: WEEK,
    weekEnd: "2026-02-08",
    method: "weekly_flat",
    methodVersionId: methodId,
    amount: "30.00",
    targetBales: "10.00",
    creditedBales: 14,
    extraBales: "4.00",
  };
  await b.q(
    `INSERT INTO factory_target_bonus_weekly_reviews (company_id, worker_id, week_start, week_end, status, bonus_amount,
       calculation_version, credited_bales, extra_bales, target_bales, method_version_id, reviewed_by, snapshot_hash,
       snapshot_json, worker_name_snapshot)
     VALUES ($1, $2, $3, '2026-02-08', 'approved', '30.00', 'v1', 14, 4, 10, $4, 'fixture', $5, $6::jsonb, 'Weekly Payee')`,
    [b.companyId, worker, WEEK, methodId, weeklyBonusReviewToken(snapshot), JSON.stringify(snapshot)]
  );
  const pay = (overrides: Record<string, unknown> = {}, agent = w.agent) =>
    agent.post(`${WEEKLY}/post`).send({
      confirm: true,
      currency: "USD",
      paymentDate: "2026-02-10",
      cashAccountId: b.cashId,
      selections: [{ weekStart: WEEK, workerId: worker, expectedAmount: "30.00" }],
      ...overrides,
    });
  return { b, worker, pay };
}

describe("daily bonus payment routes", () => {
  it("limits payment accounts and history to Admins and validates the range", () =>
    withFactoryWorld(async (w) => {
      const { b } = await dailyWorld(w);
      const accounts = await w.agent.get(`${DAILY}/payment-accounts`);
      expect(accounts.status).toBe(200);
      expect(accounts.body.accounts.map((a: { id: number }) => a.id)).toContain(b.cashId);
      const manager = await w.agentFor("Manager");
      expect((await manager.get(`${DAILY}/payment-accounts`)).status).toBe(403);
      expect((await manager.get(`${DAILY}/payments`).query({ start: DAY, end: DAY })).status).toBe(403);
      for (const query of [
        { start: DAY, end: "nope" },
        { start: "2026-02-01", end: DAY },
        { start: "2024-01-01", end: "2026-01-06" },
      ]) {
        const res = await w.agent.get(`${DAILY}/payments`).query(query);
        expect(res.status, JSON.stringify(query)).toBe(400);
      }
      const history = await w.agent.get(`${DAILY}/payments`).query({ start: DAY, end: DAY });
      expect(history.status).toBe(200);
      expect(history.body.payments).toEqual([expect.objectContaining({ approvedAmount: "2.00", paymentId: null })]);
    }));

  it("posts once, replays a retry and reverses only when confirmed", () =>
    withFactoryWorld(async (w) => {
      const { b, pay } = await dailyWorld(w);
      const manager = await w.agentFor("Manager");
      const before = await counts(b);
      expect((await pay({}, manager)).status).toBe(403);
      expect(await counts(b)).toEqual(before);

      const first = await pay();
      expect(first.status).toBe(201);
      expect(first.headers["x-idempotent-replay"]).toBeUndefined();
      const afterPay = await counts(b);
      expect(Number(afterPay.daily)).toBe(1);
      const retry = await pay();
      expect(retry.status).toBe(200);
      expect(retry.headers["x-idempotent-replay"]).toBe("true");
      expect(await counts(b)).toEqual(afterPay);

      const [{ id }] = await b.q<{ id: number }>(`SELECT id FROM factory_target_bonus_payments WHERE company_id = $1`, [
        b.companyId,
      ]);
      const reverse = (body: Record<string, unknown>, agent = w.agent) =>
        agent.post(`${DAILY}/payments/${id}/reverse`).send(body);
      expect((await reverse({ confirm: true }, manager)).status).toBe(403);
      expect((await reverse({ reason: "wrong worker", reversalDate: "2026-01-09" })).status).toBe(400);
      const noDate = await reverse({ confirm: true, reason: null, reversalDate: null });
      expect([noDate.status, noDate.body.message]).toEqual([400, "Choose a valid reversal date"]);
      expect(await counts(b)).toEqual(afterPay);

      const body = { confirm: true, reason: "wrong worker", reversalDate: "2026-01-09" };
      const reversed = await reverse(body);
      expect(reversed.status).toBe(200);
      expect(reversed.headers["x-idempotent-replay"]).toBeUndefined();
      const replay = await reverse(body);
      expect(replay.status).toBe(200);
      expect(replay.headers["x-idempotent-replay"]).toBe("true");
      const [claim] = await b.q(`SELECT status FROM factory_target_bonus_payments WHERE id = $1`, [id]);
      expect(claim.status).toBe("REVERSED");
    }));

  it("returns service and database refusals as 400 without writing", () =>
    withFactoryWorld(async (w) => {
      const { b, pay } = await dailyWorld(w);
      const before = await counts(b);
      const expense = await b.ledger("NOTCASH", "Expense");
      const wrongAccount = await pay({ cashAccountId: expense });
      expect(wrongAccount.status).toBe(400);
      expect(wrongAccount.body.message).toBe("Choose an active Cash or Bank account belonging to this factory");
      const outOfRange = await pay({ cashAccountId: 99999999999 });
      expect([outOfRange.status, outOfRange.body.message]).toEqual([
        400,
        "The request contains invalid database values.",
      ]);
      const unconfirmed = await pay({ confirm: false });
      expect(unconfirmed.status).toBe(400);
      expect(await counts(b)).toEqual(before);
    }));
});

describe("weekly bonus payment routes", () => {
  it("lists reviews to Admins only, validates the range and refuses Managers", () =>
    withFactoryWorld(async (w) => {
      const { pay, b } = await weeklyWorld(w);
      const manager = await w.agentFor("Manager");
      expect((await manager.get(WEEKLY).query({ start: WEEK, end: WEEK })).status).toBe(403);
      for (const query of [
        { start: "x", end: WEEK },
        { start: WEEK, end: "2026-02-31" },
        { start: "2026-03-01", end: WEEK },
        { start: "2025-01-01", end: WEEK },
      ]) {
        expect((await w.agent.get(WEEKLY).query(query)).status, JSON.stringify(query)).toBe(400);
      }
      const list = await w.agent.get(WEEKLY).query({ start: WEEK, end: WEEK });
      expect(list.status).toBe(200);
      expect(list.headers["cache-control"]).toBe("private, no-store");
      expect(list.body).toMatchObject({ currency: "USD", paymentClassification: "Payroll Deposit Expense" });
      expect(list.body.payments).toEqual([expect.objectContaining({ approvedAmount: "30.00", paymentId: null })]);
      const before = await counts(b);
      expect((await pay({}, manager)).status).toBe(403);
      expect(await counts(b)).toEqual(before);
    }));

  it("posts once, replays, refuses bad input and reverses only when confirmed", () =>
    withFactoryWorld(async (w) => {
      const { b, pay } = await weeklyWorld(w);
      const before = await counts(b);
      expect((await pay({ currency: "EUR" })).status).toBe(400);
      const outOfRange = await pay({ cashAccountId: 99999999999 });
      expect([outOfRange.status, outOfRange.body.message]).toEqual([
        400,
        "The request contains invalid database values.",
      ]);
      expect(await counts(b)).toEqual(before);

      const first = await pay();
      expect(first.status).toBe(201);
      const afterPay = await counts(b);
      expect(Number(afterPay.weekly)).toBe(1);
      const retry = await pay();
      expect([retry.status, retry.headers["x-idempotent-replay"]]).toEqual([200, "true"]);
      expect(await counts(b)).toEqual(afterPay);

      const [{ id }] = await b.q<{ id: number }>(
        `SELECT id FROM factory_target_bonus_weekly_payments WHERE company_id = $1`,
        [b.companyId]
      );
      const reverse = (body: Record<string, unknown>, agent = w.agent) =>
        agent.post(`${WEEKLY}/${id}/reverse`).send(body);
      const manager = await w.agentFor("Manager");
      expect((await reverse({ confirm: true }, manager)).status).toBe(403);
      expect((await reverse({ reason: "dup" })).status).toBe(400);
      const noReason = await reverse({ confirm: true, reversalDate: "2026-02-11", reason: null });
      expect(noReason.status).toBe(400);
      const noDate = await reverse({ confirm: true, reason: "dup" });
      expect([noDate.status, noDate.body.message]).toEqual([400, "Choose a valid reversal date"]);
      const missing = await w.agent.post(`${WEEKLY}/2147483000/reverse`).send({
        confirm: true,
        reversalDate: "2026-02-11",
        reason: "dup",
      });
      expect(missing.status).toBe(404);
      expect(await counts(b)).toEqual(afterPay);

      const body = { confirm: true, reversalDate: "2026-02-11", reason: "dup" };
      const reversed = await reverse(body);
      expect([reversed.status, reversed.headers["x-idempotent-replay"]]).toEqual([200, undefined]);
      const replay = await reverse(body);
      expect([replay.status, replay.headers["x-idempotent-replay"]]).toEqual([200, "true"]);
    }));
});
