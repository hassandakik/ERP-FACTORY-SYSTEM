/**
 * applyZeroCostMixBatchSourcesFix and getZeroCostMixBatchSourcesPreview
 * (server/services/factory/raw-stock-recalc/source-mismatches.ts), run inside
 * one rolled-back factory company.
 *
 * Pinned: unknown and foreign sources are ignored; zero-weight sources, a
 * container with no resolvable USD cost, a supplier with neither a locked rate
 * nor a manual rate, and a direct-from-supplier source with no manual rate are
 * skipped without writing; a container without raw stock is priced from its own
 * landed cost; a supplier's locked rate wins over a manual rate; re-applying the
 * same cost is an idempotent no-op; the audit hook sees every applied fix.
 */
import { describe, expect, it } from "vitest";

import { withFactoryWorld, type FactoryWorld } from "./helpers/rolledBackFactoryApp";
import {
  applyZeroCostMixBatchSourcesFix,
  getZeroCostMixBatchSourcesPreview,
  type ZeroCostSourceFixResult,
} from "../server/services/factory/raw-stock-recalc/source-mismatches";

let seq = 0;

async function batch(w: FactoryWorld, companyId = w.companyId) {
  return w.one(
    `INSERT INTO factory_mix_batches (company_id, batch_code, total_weight_kg, total_cost, cost_per_kg, status)
     VALUES ($1, $2, '100', '0', '0', 'ACTIVE') RETURNING id`,
    [companyId, `${w.tag}-MB${++seq}`]
  );
}

const supplier = (w: FactoryWorld, lockedRate: string | null, companyId = w.companyId) =>
  w.one(
    `INSERT INTO factory_suppliers (company_id, name, current_raw_material_cost_per_kg_usd)
     VALUES ($1, $2, $3) RETURNING id`,
    [companyId, `${w.tag}-S${++seq}`, lockedRate]
  );

/**
 * A source with no container and no pricing supplier is "direct from supplier":
 * the database still requires an inventory owner, which carries no locked rate.
 */
async function source(
  w: FactoryWorld,
  batchId: number,
  opts: { containerId?: number; supplierId?: number; weightKg?: string; costPerKg?: string; companyId?: number } = {}
) {
  const weight = opts.weightKg ?? "100";
  const cost = opts.costPerKg ?? "0";
  const owner = opts.containerId || opts.supplierId ? null : await supplier(w, "4", opts.companyId ?? w.companyId);
  return w.one(
    `INSERT INTO factory_mix_batch_sources (mix_batch_id, container_id, supplier_id, inventory_supplier_id,
       weight_kg, cost_per_kg, total_cost)
     VALUES ($1, $2, $3, $4, $5, $6, ($5::numeric * $6::numeric)) RETURNING id`,
    [batchId, opts.containerId ?? null, opts.supplierId ?? null, owner, weight, cost]
  );
}

async function container(w: FactoryWorld, opts: { currency?: string; totalKg?: string; rate?: string } = {}) {
  return w.one(
    `INSERT INTO factory_containers (company_id, container_number, supplier_id, currency_code, total_kg,
       rate_per_kg, status)
     VALUES ($1, $2, $3, $4, $5, $6, 'OFFLOADED') RETURNING id`,
    [
      w.companyId,
      `${w.tag}-C${++seq}`,
      await supplier(w, null),
      opts.currency ?? "USD",
      opts.totalKg ?? "1000",
      opts.rate ?? "2",
    ]
  );
}

const sourceCost = async (w: FactoryWorld, id: number) => {
  const [row] = await w.q<{ cost: string; total: string }>(
    `SELECT cost_per_kg::text AS cost, total_cost::text AS total FROM factory_mix_batch_sources WHERE id = $1`,
    [id]
  );
  return { cost: Number(row.cost), total: Number(row.total) };
};

describe("zero-cost mix batch source fix", () => {
  it("ignores unknown and foreign sources and skips unpriceable ones without writing", () =>
    withFactoryWorld(async (w) => {
      const other = await w.one(
        `INSERT INTO companies (code, name, company_type, base_currency) VALUES ($1::varchar, $1::text, 'factory', 'USD') RETURNING id`,
        [`${w.tag}X`.slice(0, 18)]
      );
      const foreign = await source(w, await batch(w, other), { companyId: other });
      const mine = await batch(w);
      const zeroWeight = await source(w, mine, { weightKg: "0" });
      const unresolvedFx = await source(w, mine, { containerId: await container(w, { currency: "EUR" }) });
      const noKg = await source(w, mine, { containerId: await container(w, { totalKg: "0" }) });
      const unlockedSupplier = await source(w, mine, { supplierId: await supplier(w, null) });
      const direct = await source(w, mine);

      const results = await applyZeroCostMixBatchSourcesFix(w.companyId, [
        2147483000,
        foreign,
        zeroWeight,
        unresolvedFx,
        noKg,
        unlockedSupplier,
        direct,
      ]);
      expect(results.map((r) => [r.sourceId, r.applied, r.skippedReason])).toEqual([
        [zeroWeight, false, "Source has zero weight."],
        [unresolvedFx, false, "Container has no resolvable USD cost."],
        [noKg, false, "Container has no resolvable USD cost."],
        [unlockedSupplier, false, "Supplier has no corrected locked rate yet — run Recompute Supplier Rates first."],
        [direct, false, "Direct-from-supplier source — requires a manually entered cost/kg."],
      ]);
      for (const id of [foreign, zeroWeight, unresolvedFx, noKg, unlockedSupplier, direct]) {
        expect(await sourceCost(w, id)).toEqual({ cost: 0, total: 0 });
      }
    }));

  it("prices a container without raw stock from its landed cost, then no-ops on a repeat", () =>
    withFactoryWorld(async (w) => {
      const plain = await container(w, { rate: "2" });
      const withCommission = await container(w, { rate: "2" });
      for (const total of ["50", "100"]) {
        await w.q(
          `INSERT INTO factory_container_commissions (company_id, container_id, person_name, commission_rate,
             commission_total, currency_code)
           VALUES ($1, $2, 'Agent', '0', $3, 'USD')`,
          [w.companyId, withCommission, total]
        );
      }
      const mine = await batch(w);
      const a = await source(w, mine, { containerId: plain });
      const b = await source(w, mine, { containerId: withCommission });
      const audited: ZeroCostSourceFixResult[] = [];
      const first = await applyZeroCostMixBatchSourcesFix(w.companyId, [a, b], {
        onAudit: async (_tx, result) => {
          audited.push(result);
        },
      });
      expect(first.map((r) => r.applied)).toEqual([true, true]);
      expect(first[0].costPerKgApplied).toBe(2);
      // The latest commission row (100 USD on 1000 kg) is the one used.
      expect(first[1].costPerKgApplied).toBeCloseTo(2.1, 6);
      expect(audited).toEqual(first);
      expect(await sourceCost(w, a)).toEqual({ cost: 2, total: 200 });

      const repeat = await applyZeroCostMixBatchSourcesFix(w.companyId, [a]);
      expect(repeat).toEqual([
        expect.objectContaining({ applied: false, skippedReason: "Source cost already matches — idempotent no-op." }),
      ]);
    }));

  it("uses the supplier's locked rate over a manual rate, and manual rates otherwise", () =>
    withFactoryWorld(async (w) => {
      const mine = await batch(w);
      const locked = await source(w, mine, { supplierId: await supplier(w, "1.5") });
      const manualSupplier = await source(w, mine, { supplierId: await supplier(w, "0") });
      const direct = await source(w, mine);
      const results = await applyZeroCostMixBatchSourcesFix(w.companyId, [locked, manualSupplier, direct], {
        manualRates: { [locked]: 9, [manualSupplier]: 1.2, [direct]: 0.75 },
      });
      expect(results.map((r) => [r.applied, r.costPerKgApplied])).toEqual([
        [true, 1.5],
        [true, 1.2],
        [true, 0.75],
      ]);
      expect(await sourceCost(w, direct)).toEqual({ cost: 0.75, total: 75 });
      // A non-positive manual rate is not a rate.
      const stillDirect = await source(w, mine);
      const refused = await applyZeroCostMixBatchSourcesFix(w.companyId, [stillDirect], {
        manualRates: { [stillDirect]: 0 },
      });
      expect(refused[0].skippedReason).toMatch(/requires a manually entered cost/);
    }));

  it("previews zero-cost sources with a corrected cost only when one is known", () =>
    withFactoryWorld(async (w) => {
      const mine = await batch(w);
      const unresolved = await source(w, mine, { containerId: await container(w, { currency: "EUR" }) });
      const locked = await source(w, mine, { supplierId: await supplier(w, "1.5") });
      // Already costed sources are not "zero cost".
      await source(w, mine, { supplierId: await supplier(w, "3"), costPerKg: "2" });
      const preview = await getZeroCostMixBatchSourcesPreview(w.companyId);
      const byId = new Map(preview.map((r) => [r.sourceId, r]));
      expect(preview).toHaveLength(2);
      expect(byId.get(unresolved)).toMatchObject({ currentCostPerKg: 0, correctedCostPerKg: null });
      expect(byId.get(locked)).toMatchObject({ currentCostPerKg: 0, correctedCostPerKg: 1.5 });
    }));
});
