/**
 * Production bonus rows (loadTargetBonusRows) against PostgreSQL in a
 * rolled-back transaction: open production days are priced live from the
 * physical Stock Entry bales without End Production, each worker is credited
 * with the bales they finalized (never a linked-team split), only Production
 * Targets planner workers are listed, an individual target is never replaced
 * by a linked team's default, bales finalized after a day was closed carry to
 * the next day, reviewed days keep their frozen figures, and closed days come
 * from the finalized snapshot. The physical bale scan runs once per query, not
 * once per worker.
 */
import { sql, type SQL } from "drizzle-orm";
import { describe, expect, it } from "vitest";

import { db } from "../server/db";
import { loadTargetBonusRows, type TargetBonusRow } from "../server/services/factory/target-bonus-review/targetBonusReview";
import { loadLiveTargetBonusRows } from "../server/services/factory/target-bonus-review/targetBonusLivePreview";
import { withRolledBackPool } from "./helpers/routedPoolClient";
import { createBonusWorld, type BonusWorld } from "./helpers/productionBonusFixture";

// Past dates so the live work-day series includes them.
const OPEN = "2026-01-06";
const CLOSED = "2026-01-07";
const AFTER_CLOSE = "2026-01-08";
const SNAPSHOT = "2026-01-09";

function withBonus(work: (b: BonusWorld) => Promise<void>) {
  return withRolledBackPool(async (client) => work(await createBonusWorld(client)));
}

let baleSeq = 0;
async function bales(b: BonusWorld, workerId: number, date: string, count: number, finalizedAt = `${date} 10:00`) {
  for (let i = 0; i < count; i++) {
    const ref = `${b.tag}L${++baleSeq}`;
    await b.q(
      `INSERT INTO factory_bales (company_id, bale_code, reference_number, weight_kg, status, finalized_by, finalized_at,
         stock_entry_date, created_at)
       VALUES ($1, $2, $2, 20, 'IN_STOCK', $3, $4::timestamp, $5, $4::timestamp)`,
      [b.companyId, ref, workerId, finalizedAt, date]
    );
  }
}

const row = (rows: TargetBonusRow[], date: string, workerId: number) =>
  rows.find((r) => r.date === date && r.workerId === workerId);

describe("live production bonus rows", () => {
  it("prices an open day from each worker's own bales and lists only planner workers", () =>
    withBonus(async (b) => {
      const ali = await b.worker("Ali");
      const bea = await b.worker("Bea");
      const cara = await b.worker("Cara");
      const outsider = await b.worker("Outsider", false);
      await b.rate("company", "1");
      // Ali has his own default target; Bea only the linked team's default.
      await b.q(
        `INSERT INTO factory_worker_production_target_defaults (company_id, worker_id, effective_from, target_bales)
         VALUES ($1, $2, '2026-01-01', 5), ($1, $3, '2026-01-01', 9)`,
        [b.companyId, ali, cara]
      );
      const link = await b.one(
        `INSERT INTO factory_worker_production_links (company_id, effective_from) VALUES ($1, '2026-01-01') RETURNING id`,
        [b.companyId]
      );
      await b.q(
        `INSERT INTO factory_worker_production_link_members (company_id, link_id, worker_id) VALUES ($1, $2, $3), ($1, $2, $4)`,
        [b.companyId, link, ali, bea]
      );
      await b.q(
        `INSERT INTO factory_worker_production_link_target_defaults (company_id, link_id, effective_from, target_bales)
         VALUES ($1, $2, '2026-01-01', 8)`,
        [b.companyId, link]
      );
      // Cara's day-specific override wins over her default.
      await b.q(
        `INSERT INTO factory_staff_tracking_entries (company_id, page_type, period_type, period_start, period_end,
           person_type, person_id, target_bales, target_overridden)
         VALUES ($1, 'production', 'daily', $2, $2, 'worker', $3, 2, TRUE)`,
        [b.companyId, OPEN, cara]
      );
      await bales(b, ali, OPEN, 7);
      await bales(b, bea, OPEN, 3);
      await bales(b, outsider, OPEN, 4);

      const rows = await loadTargetBonusRows(db, b.companyId, OPEN, OPEN);
      // No End Production: the open day is calculated live from Stock Entry.
      expect(row(rows, OPEN, ali)).toMatchObject({
        producedBales: 7,
        targetBales: 5,
        extraBales: 2,
        proposedAmount: 2,
        linkGroupId: link,
        status: "pending",
        targetConfigured: true,
        sourceFinalized: false,
      });
      // Bea keeps her own 3 bales (no 5/5 team split) and falls back to the link default.
      expect(row(rows, OPEN, bea)).toMatchObject({
        producedBales: 3,
        targetBales: 8,
        extraBales: 0,
        linkGroupId: link,
      });
      expect(row(rows, OPEN, cara)).toMatchObject({ producedBales: 0, targetBales: 2, targetConfigured: true });
      expect(row(rows, OPEN, outsider)).toBeUndefined();
    }));

  it("carries bales finalized after a day's End Production to the next open day", () =>
    withBonus(async (b) => {
      const ali = await b.worker("Ali");
      await b.q(
        `INSERT INTO factory_staff_tracking_period_closures (company_id, page_type, period_type, period_start, period_end, ended_at)
         VALUES ($1, 'production', 'daily', $2, $2, $3)`,
        [b.companyId, CLOSED, `${CLOSED} 18:00`]
      );
      await bales(b, ali, CLOSED, 2, `${CLOSED} 17:00`);
      await bales(b, ali, CLOSED, 1, `${CLOSED} 19:30`);
      await bales(b, ali, AFTER_CLOSE, 2);

      const rows = await loadTargetBonusRows(db, b.companyId, CLOSED, AFTER_CLOSE);
      // The closed day is not re-priced live; its late bale belongs to the next day.
      expect(rows.some((r) => r.date === CLOSED && r.sourceFinalized === false)).toBe(false);
      expect(row(rows, AFTER_CLOSE, ali)).toMatchObject({ producedBales: 3, targetConfigured: false });
    }));

  it("keeps a reviewed day's frozen figures and reads closed days from their snapshot", () =>
    withBonus(async (b) => {
      const ali = await b.worker("Ali");
      const bea = await b.worker("Bea");
      await b.rate("company", "1");
      await b.review(OPEN, bea, { produced: 4, target: "2", extra: "2", rate: "4.995", amount: "9.99" });
      await bales(b, bea, OPEN, 1);
      await b.day(SNAPSHOT, ali, 5, 6);

      const rows = await loadTargetBonusRows(db, b.companyId, OPEN, SNAPSHOT);
      expect(row(rows, OPEN, bea)).toMatchObject({
        producedBales: 4,
        targetBales: 2,
        lockedAmount: 9.99,
        proposedAmount: 9.99,
        status: "approved",
      });
      const closed = rows.filter((r) => r.date === SNAPSHOT && r.workerId === ali);
      expect(closed).toHaveLength(1);
      expect(closed[0]).toMatchObject({ producedBales: 6, targetBales: 5 });
      expect(closed[0].sourceFinalized).not.toBe(false);
    }));
});

/** Runs each statement once under EXPLAIN ANALYZE, then for real. */
function explainingExecutor(plans: unknown[]) {
  return {
    async execute(query: SQL) {
      const explained = await db.execute(sql`EXPLAIN (ANALYZE, FORMAT JSON) ${query}`);
      plans.push((explained.rows[0] as { "QUERY PLAN": unknown })["QUERY PLAN"]);
      return db.execute(query);
    },
  } as unknown as typeof db;
}

function baleScans(plan: unknown): Array<{ loops: number }> {
  const scans: Array<{ loops: number }> = [];
  const walk = (node: Record<string, unknown>) => {
    if (node["Relation Name"] === "factory_bales") scans.push({ loops: Number(node["Actual Loops"]) });
    for (const child of (node.Plans as Array<Record<string, unknown>> | undefined) ?? []) walk(child);
  };
  for (const root of plan as Array<{ Plan: Record<string, unknown> }>) walk(root.Plan);
  return scans;
}

describe("live production bonus query shape", () => {
  it("scans physical bales once per date path, however many workers are listed", () =>
    withBonus(async (b) => {
      const scansFor = async () => {
        const plans: unknown[] = [];
        await loadLiveTargetBonusRows(explainingExecutor(plans), b.companyId, OPEN, AFTER_CLOSE);
        expect(plans).toHaveLength(1);
        return baleScans(plans[0]);
      };
      const first = await b.worker("Solo");
      await bales(b, first, OPEN, 2);
      const one = await scansFor();
      for (let i = 0; i < 12; i++) await bales(b, await b.worker(`Worker ${i}`), OPEN, 1);
      const many = await scansFor();

      // Same-day bales and the after-closure carry path: two scans, each run at
      // most once (a per-worker correlated scan would loop once per worker).
      expect(one.length).toBeLessThanOrEqual(2);
      expect(many).toHaveLength(one.length);
      expect(many.every((scan) => scan.loops <= 1)).toBe(true);
    }));
});
