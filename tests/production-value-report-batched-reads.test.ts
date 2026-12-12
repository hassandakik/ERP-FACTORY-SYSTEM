/**
 * The Factory production-value report resolves supplier names, locked rates
 * and container owners for all mix sources in batched reads: the statements
 * it issues do not grow with the number of suppliers in the period, and it
 * never looks a supplier up one id at a time. Recorded on a rolled-back world.
 */
import { afterAll, describe, expect, it } from "vitest";
import { withFactoryWorld, type FactoryWorld } from "./helpers/rolledBackFactoryApp";
import { recordWorldQueries } from "./helpers/recordWorldQueries";
import { closeTestServer } from "./setup";

afterAll(() => closeTestServer());

const today = new Date().toISOString().slice(0, 10);

async function seed(world: FactoryWorld, suppliers: number, prefix: string) {
  const batch = await world.one(
    `INSERT INTO factory_mix_batches (company_id, batch_code, batch_number, status, total_weight_kg, used_kg)
     VALUES ($1, $2::text, $2::text, 'ACTIVE', '100', '0') RETURNING id`,
    [world.companyId, `${world.tag}${prefix}`]
  );
  const names: string[] = [];
  for (let index = 0; index < suppliers; index += 1) {
    const name = `${world.tag} ${prefix} supplier ${index}`;
    names.push(name);
    // A persisted locked rate (the normal state; legacy suppliers without one
    // still derive it individually by design).
    const supplier = await world.one(
      `INSERT INTO factory_suppliers (company_id, name, current_raw_material_cost_per_kg_usd)
       VALUES ($1, $2, '1.5') RETURNING id`,
      [world.companyId, name]
    );
    await world.q(
      `INSERT INTO factory_mix_batch_sources (mix_batch_id, weight_kg, cost_per_kg, source_type, supplier_id)
       VALUES ($1, '10', '1.5', 'CONTAINER', $2)`,
      [batch, supplier]
    );
  }
  return names;
}

async function report(world: FactoryWorld) {
  let body: { supplierMixBreakdown?: unknown } = {};
  const issued = await recordWorldQueries(world.client, async () => {
    const res = await world.agent.get(`/api/factory/production-value-report?from=${today}&to=${today}`);
    expect(res.status, res.text).toBe(200);
    body = res.body;
  });
  return { issued, body };
}

describe("production value report reads", () => {
  it("issues the same statements for 2 or 6 suppliers and names them all", async () => {
    const statements: number[] = [];
    for (const suppliers of [2, 6]) {
      await withFactoryWorld(async (world) => {
        const names = await seed(world, suppliers, "A");
        await report(world); // warm per-session caches
        const { issued, body } = await report(world);
        const text = JSON.stringify(body.supplierMixBreakdown);
        for (const name of names) expect(text, name).toContain(name);
        // No per-id supplier lookups: names come from one ANY($1) read.
        expect(issued.filter((sql) => /FROM factory_suppliers WHERE id = \$1\b/.test(sql))).toEqual([]);
        // The IDs are derived from selected-company batches, but must not be
        // trusted as authorization for names referenced by malformed legacy rows.
        const nameReads = issued.filter((sql) => /SELECT id, name FROM factory_suppliers WHERE id = ANY\(\$1\)/i.test(sql));
        expect(nameReads).toHaveLength(1);
        expect(nameReads[0]).toContain("AND company_id = $2");
        statements.push(issued.length);
      });
    }
    expect(statements[1]).toBe(statements[0]);
  });
});
