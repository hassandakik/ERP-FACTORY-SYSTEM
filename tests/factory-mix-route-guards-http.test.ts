/**
 * Mix batch write guards over HTTP in a rolled-back world: creating a mix
 * waits on the company's mix-code sequence lock, finalizing an unused
 * remainder records the reviewed waste kg and reason in the audit log,
 * deleting a mix refuses a container reversal it cannot match to exactly one
 * raw-stock row instead of dropping it, and a mix consumed by a live
 * downstream mix cannot be deleted while one consumed only by a soft-deleted
 * downstream mix can.
 */
import pg from "pg";
import { describe, expect, it } from "vitest";

import { withFactoryWorld, type FactoryWorld } from "./helpers/rolledBackFactoryApp";

const URL = "/api/factory/mix-batches";
let seq = 0;

async function supplier(w: FactoryWorld) {
  return w.one(
    `INSERT INTO factory_suppliers (company_id, name, current_raw_material_cost_per_kg_usd) VALUES ($1, $2, '0.4') RETURNING id`,
    [w.companyId, `${w.tag} S${++seq}`]
  );
}

async function container(w: FactoryWorld, supplierId: number, rawRows = 1) {
  const containerId = await w.one(
    `INSERT INTO factory_containers (company_id, container_number, supplier_id) VALUES ($1, $2, $3) RETURNING id`,
    [w.companyId, `${w.tag}C${++seq}`, supplierId]
  );
  for (let i = 0; i < rawRows; i++) {
    await w.q(
      `INSERT INTO factory_raw_stock (company_id, container_id, received_kg, used_kg, cost_per_kg_usd, offloaded_at)
       VALUES ($1, $2, '100', '40', '0.4', NOW())`,
      [w.companyId, containerId]
    );
  }
  return containerId;
}

async function mix(w: FactoryWorld, extra: { usedKg?: string; status?: string; deleted?: boolean } = {}) {
  return w.one(
    `INSERT INTO factory_mix_batches (company_id, batch_code, batch_number, status, total_weight_kg, used_kg, cost_per_kg,
       total_cost, deleted_at)
     VALUES ($1, $2::varchar, $2::text, $3, '20', $4, '0.4', '8', CASE WHEN $5::boolean THEN now() END) RETURNING id`,
    [w.companyId, `${w.tag}M${++seq}`, extra.status ?? "OPEN", extra.usedKg ?? "0", extra.deleted ?? false]
  );
}

async function containerSource(w: FactoryWorld, mixId: number, containerId: number, supplierId: number) {
  await w.q(
    `INSERT INTO factory_mix_batch_sources (mix_batch_id, container_id, supplier_id, weight_kg, cost_per_kg, total_cost, source_type)
     VALUES ($1, $2, $3, '20', '0.4', '8', 'CONTAINER')`,
    [mixId, containerId, supplierId]
  );
}

describe("mix batch write guards", () => {
  it("creates a mix only once the company's mix-code sequence lock is free", () =>
    withFactoryWorld(async (w) => {
      const s = await supplier(w);
      const containerId = await container(w, s);
      const holder = new pg.Client({ connectionString: process.env.DATABASE_URL });
      await holder.connect();
      try {
        await holder.query("BEGIN");
        await holder.query("SELECT pg_advisory_xact_lock(hashtext('factory_mix_batch_sequence'), $1)", [w.companyId]);
        let settled = false;
        const pending = Promise.resolve(w.agent.post(URL).send({ sources: [{ containerId, weightKg: "5" }] })).finally(
          () => {
            settled = true;
          }
        );
        await new Promise((resolve) => setTimeout(resolve, 400));
        expect(settled, "mix creation must wait for the sequence lock").toBe(false);
        await holder.query("COMMIT");
        const res = await pending;
        expect(res.status, res.text).toBeLessThan(300);
      } finally {
        await holder.query("ROLLBACK").catch(() => undefined);
        await holder.end();
      }
    }));

  it("audits the reviewed waste kg and reason when a remainder is finalized", () =>
    withFactoryWorld(async (w) => {
      const id = await mix(w, { usedKg: "12" });
      const res = await w.agent
        .post(`${URL}/${id}/finalize`)
        .send({ confirmRemainderAsWaste: true, wasteKg: "8.000", wasteReason: "Swept remainder, reviewed" });
      expect(res.status, res.text).toBe(200);
      const [audit] = await w.q<{ changes: Record<string, { new: unknown }> }>(
        `SELECT changes FROM audit_log WHERE table_name = 'factory_mix_batches' AND record_id = $1
         ORDER BY id DESC LIMIT 1`,
        [id]
      );
      expect(audit.changes.confirmedWasteKg.new).toBe("8.000");
      expect(audit.changes.wasteReason.new).toBe("Swept remainder, reviewed");
    }));

  it("refuses a container reversal with no raw-stock row to give back instead of dropping it", () =>
    withFactoryWorld(async (w) => {
      const s = await supplier(w);
      const containerId = await container(w, s, 0);
      const id = await mix(w);
      await containerSource(w, id, containerId, s);
      const res = await w.agent.delete(`${URL}/${id}`);
      expect(res.status).toBe(409);
      expect(res.body.code).toBe("MIX_BATCH_LIFECYCLE_REFUSED");
      const [row] = await w.q<{ deleted: boolean }>(
        `SELECT deleted_at IS NOT NULL AS deleted FROM factory_mix_batches WHERE id = $1`,
        [id]
      );
      expect(row.deleted).toBe(false);
    }));

  it("treats only live downstream mixes as dependencies when deleting", () =>
    withFactoryWorld(async (w) => {
      const upstream = await mix(w);
      const live = await mix(w);
      await w.q(
        `INSERT INTO factory_mix_batch_sources (mix_batch_id, source_batch_id, source_id, weight_kg, source_type)
         VALUES ($1, $2, $2, '5', 'BATCH')`,
        [live, upstream]
      );
      expect((await w.agent.delete(`${URL}/${upstream}`)).status).toBe(409);

      await w.q(`UPDATE factory_mix_batches SET deleted_at = now() WHERE id = $1`, [live]);
      const res = await w.agent.delete(`${URL}/${upstream}`);
      expect(res.status, res.text).toBe(200);
    }));
});
