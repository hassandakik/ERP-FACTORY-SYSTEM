/**
 * Daily approvals, weekly decisions and manual payouts all claim the same
 * company-wide production bonus lock before checking for an overlapping claim,
 * so two of them can never both pass the duplicate check concurrently. Each
 * request is sent while another connection holds that lock: it must wait, then
 * complete once the lock is released.
 */
import { randomUUID } from "node:crypto";
import pg from "pg";
import { describe, expect, it } from "vitest";

import { withFactoryWorld, type FactoryWorld } from "./helpers/rolledBackFactoryApp";
import { createBonusWorld } from "./helpers/productionBonusFixture";

const PRODUCTION_BONUS_LOCK = 84023;
const DAY = "2026-01-05";

async function heldWhile<T>(companyId: number, request: () => Promise<T>): Promise<T> {
  const holder = new pg.Client({ connectionString: process.env.DATABASE_URL });
  await holder.connect();
  try {
    await holder.query("BEGIN");
    await holder.query("SELECT pg_advisory_xact_lock($1, $2)", [PRODUCTION_BONUS_LOCK, companyId]);
    let settled = false;
    const pending = Promise.resolve(request()).finally(() => {
      settled = true;
    });
    await new Promise((resolve) => setTimeout(resolve, 400));
    expect(settled, "the claim must wait for the company bonus lock").toBe(false);
    await holder.query("COMMIT");
    return await pending;
  } finally {
    await holder.query("ROLLBACK").catch(() => undefined);
    await holder.end();
  }
}

async function bonusDay(w: FactoryWorld) {
  const b = await createBonusWorld(w.client, w.companyId);
  const worker = await b.worker("Locked Worker");
  await b.rate("company", "2");
  await b.day(DAY, worker, 5, 8);
  return { b, worker };
}

describe("production bonus claims share one company lock", () => {
  it("serializes a daily approval", () =>
    withFactoryWorld(async (w) => {
      const { worker } = await bonusDay(w);
      const res = await heldWhile(w.companyId, () =>
        w.agent.post("/api/factory/staff-tracking/production-bonuses/decide").send({
          decisions: [{ date: DAY, workerId: worker, decision: "approved", expectedAmount: 6 }],
        })
      );
      expect(res.status, res.text).toBe(200);
    }));

  it("serializes a manual bonus payout", () =>
    withFactoryWorld(async (w) => {
      const { b, worker } = await bonusDay(w);
      const res = await heldWhile(w.companyId, () =>
        w.agent.post("/api/factory/production-target-bonuses/checkout/manual-pay").send({
          confirm: true,
          currency: "USD",
          weekStart: DAY,
          rosterDate: DAY,
          paymentDate: "2026-01-10",
          cashAccountId: b.cashId,
          requestKey: randomUUID(),
          selections: [{ workerId: worker, amount: "12.50" }],
        })
      );
      expect(res.status, res.text).toBe(201);
    }));

  it("serializes a weekly bonus decision", () =>
    withFactoryWorld(async (w) => {
      const b = await createBonusWorld(w.client, w.companyId);
      const workerId = await b.worker("Weekly Locked");
      await b.weeklyMethod(DAY, "weekly_flat", "25");
      await b.day(DAY, workerId, 2, 4, ["Cream", "Cream", "Cream", "Cream"]);
      await b.q(
        `UPDATE factory_staff_tracking_entries SET produced_bales = 4 WHERE company_id = $1 AND person_id = $2`,
        [b.companyId, workerId]
      );
      const preview = await w.agent.get("/api/factory/production-target-bonuses/weekly-preview").query({ weekOf: DAY });
      const worker = preview.body.workers.find((row: { workerId: number }) => row.workerId === workerId);
      const res = await heldWhile(w.companyId, () =>
        w.agent.post("/api/factory/production-target-bonuses/weekly-reviews/decide").send({
          confirm: true,
          weekStart: DAY,
          workerId,
          decision: "approved",
          expectedAmount: "25.00",
          reviewToken: worker.reviewToken,
        })
      );
      expect(res.status, res.text).toBe(201);
    }));
});
