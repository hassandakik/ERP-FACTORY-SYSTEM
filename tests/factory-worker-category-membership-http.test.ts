/**
 * Factory worker category membership over HTTP in a rolled-back world: every
 * way of deactivating a worker (edit to inactive, end contract, settle and
 * end with or without a settlement) removes them from their categories, and
 * the category routes read and write active workers only.
 */
import { describe, expect, it } from "vitest";

import { withFactoryWorld, type FactoryWorld } from "./helpers/rolledBackFactoryApp";

async function worker(w: FactoryWorld, name: string, active = true) {
  return w.one(
    `INSERT INTO factory_workers (company_id, full_name, active, hourly_rate) VALUES ($1, $2, $3, '1') RETURNING id`,
    [w.companyId, name, active]
  );
}

async function members(w: FactoryWorld, categoryId: number) {
  const [row] = await w.q<{ worker_ids: unknown[] }>(`SELECT worker_ids FROM factory_worker_categories WHERE id = $1`, [
    categoryId,
  ]);
  return row.worker_ids.map(Number).sort((a, b) => a - b);
}

describe("factory worker category membership", () => {
  it("drops a worker from every category whichever way they are deactivated", () =>
    withFactoryWorld(async (w) => {
      const edited = await worker(w, "Edited");
      const ended = await worker(w, "Ended");
      const skipped = await worker(w, "Skipped");
      const settled = await worker(w, "Settled");
      const stays = await worker(w, "Stays");
      const all = [edited, ended, skipped, settled, stays];
      const first = await w.one(
        `INSERT INTO factory_worker_categories (company_id, name, worker_ids) VALUES ($1, 'Pressing', $2::jsonb) RETURNING id`,
        [w.companyId, JSON.stringify(all)]
      );
      const second = await w.one(
        `INSERT INTO factory_worker_categories (company_id, name, worker_ids) VALUES ($1, 'Sorting', $2::jsonb) RETURNING id`,
        [w.companyId, JSON.stringify(all.map(String))]
      );

      expect((await w.agent.patch(`/api/factory/workers/${edited}`).send({ active: false })).status).toBe(200);
      expect((await w.agent.post(`/api/factory/workers/${ended}/end-contract`).send({})).status).toBe(200);
      const skip = await w.agent
        .post(`/api/factory/workers/${skipped}/settle-and-end`)
        .send({ skipSettlement: true, endDate: "2026-01-31" });
      expect(skip.status, skip.text).toBe(200);
      const settle = await w.agent
        .post(`/api/factory/workers/${settled}/settle-and-end`)
        .send({ startDate: "2026-01-01", endDate: "2026-01-31", hoursWorked: "2" });
      expect(settle.status, settle.text).toBe(200);

      expect(await members(w, first)).toEqual([stays]);
      expect(await members(w, second)).toEqual([stays]);
    }));

  it("reads and writes category members as active workers only", () =>
    withFactoryWorld(async (w) => {
      const active = await worker(w, "Active");
      const inactive = await worker(w, "Inactive", false);
      const stale = await w.one(
        `INSERT INTO factory_worker_categories (company_id, name, worker_ids) VALUES ($1, 'Legacy', $2::jsonb) RETURNING id`,
        [w.companyId, JSON.stringify([active, inactive])]
      );

      const list = await w.agent.get("/api/factory/worker-categories");
      expect(list.status, list.text).toBe(200);
      const legacy = list.body.find((category: { id: number }) => category.id === stale);
      expect(legacy.workerIds.map(Number)).toEqual([active]);
      expect(await members(w, stale)).toEqual([active]);

      const created = await w.agent
        .post("/api/factory/worker-categories")
        .send({ name: "New Team", workerIds: [active, inactive] });
      expect(created.status, created.text).toBeLessThan(300);
      expect(await members(w, Number(created.body.id))).toEqual([active]);

      const patched = await w.agent
        .patch(`/api/factory/worker-categories/${stale}`)
        .send({ name: "Legacy", workerIds: [inactive, active] });
      expect(patched.status, patched.text).toBe(200);
      expect(await members(w, stale)).toEqual([active]);
    }));
});
