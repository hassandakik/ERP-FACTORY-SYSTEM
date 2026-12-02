/**
 * The Factory costing-integrity report over HTTP: an Admin reads, for the
 * selected Factory company only, how persisted source values, mix-batch
 * headers and bales disagree with the central costing engine, without writing
 * anything; other roles are refused.
 */
import { afterAll, describe, expect, it } from "vitest";
import { withFactoryWorld } from "./helpers/rolledBackFactoryApp";
import { closeTestServer } from "./setup";

const REPORT = "/api/factory/raw-stock/diagnostics/costing-integrity";

afterAll(() => closeTestServer());

describe("Factory costing-integrity report", () => {
  it("reports source, batch-header and bale mismatches read-only, for Admins only", () =>
    withFactoryWorld(async (w) => {
      const batch = (code: string, costPerKg: string, totalCost: string) =>
        w.one(
          `INSERT INTO factory_mix_batches (company_id, batch_code, batch_number, status, total_weight_kg, used_kg,
             cost_per_kg, total_cost)
           VALUES ($1, $2::text, $2::text, 'OPEN', '100', '0', $3, $4) RETURNING id`,
          [w.companyId, `${w.tag}${code}`, costPerKg, totalCost]
        );
      const supplierId = await w.one(
        `INSERT INTO factory_suppliers (company_id, name) VALUES ($1, 'Costing') RETURNING id`,
        [w.companyId]
      );
      const source = (batchId: number, kg: string, costPerKg: string, totalCost: string) =>
        w.q(
          `INSERT INTO factory_mix_batch_sources (mix_batch_id, weight_kg, cost_per_kg, total_cost, source_type, supplier_id)
           VALUES ($1, $2, $3, $4, 'CONTAINER', $5)`,
          [batchId, kg, costPerKg, totalCost, supplierId]
        );
      const bale = (batchId: number, ref: string, costPerKg: string, totalCost: string) =>
        w.q(
          `INSERT INTO factory_bales (company_id, reference_number, mix_batch_id, weight_kg, cost_per_kg, total_cost, status)
           VALUES ($1, $2, $3, '10', $4, $5, 'IN_STOCK')`,
          [w.companyId, `${w.tag}${ref}`, batchId, costPerKg, totalCost]
        );

      // Consistent: 60 kg @ 1 + 40 kg @ 2 = 140, so 1.4/kg; a 10 kg bale costs 14.
      const good = await batch("OK", "1.4", "140");
      await source(good, "60", "1", "60");
      await source(good, "40", "2", "80");
      await bale(good, "B1", "1.4", "14");
      // Inconsistent: the header says 1/kg, one source total disagrees with
      // kg x rate, and a bale was priced at a rate other than its batch's.
      const bad = await batch("BAD", "1", "100");
      await source(bad, "50", "1", "50");
      await source(bad, "50", "2", "90");
      await bale(bad, "B2", "1.2", "12");

      const snapshot = () =>
        w.q(
          `SELECT b.cost_per_kg, b.total_cost, s.total_cost AS source_total, fb.cost_per_kg AS bale_rate
           FROM factory_mix_batches b JOIN factory_mix_batch_sources s ON s.mix_batch_id = b.id
           JOIN factory_bales fb ON fb.mix_batch_id = b.id WHERE b.company_id = $1 ORDER BY s.id`,
          [w.companyId]
        );
      const before = await snapshot();

      const res = await w.agent.get(REPORT);
      expect(res.status, res.text).toBe(200);
      expect(res.body.companyId).toBe(w.companyId);
      expect(res.body.summary).toMatchObject({
        batchCount: 2,
        sourceCount: 4,
        baleCount: 2,
        sourceValueMismatchCount: 1,
        batchHeaderMismatchCount: 1,
        baleMismatchCount: 1,
        calculationErrorCount: 0,
      });
      expect(res.body.batchMismatches).toEqual([expect.objectContaining({ batchId: bad, sourceMismatchCount: 1 })]);
      expect(res.body.baleMismatches).toEqual([expect.objectContaining({ batchId: bad })]);
      // Diagnostics never repair what they find.
      expect(await snapshot()).toEqual(before);

      for (const role of ["Manager", "Accountant"]) {
        const other = await w.agentFor(role);
        expect((await other.get(REPORT)).status, role).toBe(403);
      }
    }));
});
