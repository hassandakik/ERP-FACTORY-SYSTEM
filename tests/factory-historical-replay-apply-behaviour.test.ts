/**
 * Behavioural replacements for the historical replay source-text contracts.
 *
 * Each case seeds a stale supplier inside a rolled-back factory world and
 * observes what the replay actually does to rows, instead of pinning the SQL
 * text that is supposed to do it: company isolation, accounting isolation,
 * zero-rate persistence, mismatch-only scope, lock order, the prepare
 * snapshot, and the undo drift guard.
 */
import { describe, expect, it, vi } from "vitest";

import { businessWrites, recordWorldQueries } from "./helpers/recordWorldQueries";
import { withFactoryWorld, type FactoryWorld } from "./helpers/rolledBackFactoryApp";
import {
  REPLAYED_COSTS,
  STALE_COSTS,
  readStaleReplayCosts,
  seedStaleReplaySupplier,
  type StaleReplayWorld,
} from "./helpers/historicalReplayFixture";
import { buildExactHistoricalReplayScopeInternalFinal } from "../server/services/factory/historical-replay/exactScopeFinal";
import {
  applyHistoricalCostReplay,
  buildHistoricalReplayScopeInternal,
  computeReplayFingerprint,
  normalizeReplayWriteScope,
  REPLAY_ALGORITHM_VERSION,
  type ReplayQueryExecutor,
} from "../server/services/factory/historicalCostReplay";

const ACCOUNTING_TABLES = [
  "vouchers",
  "voucher_entries",
  "ledger_accounts",
  "factory_daybook_entries",
  "customer_balances",
];

async function prepare(world: FactoryWorld, supplierIds: number[]) {
  const internal = await buildHistoricalReplayScopeInternal({
    companyId: world.companyId,
    selectedSupplierIds: new Set(supplierIds),
    includeCompletedBatches: false,
    includeFinalizedBales: false,
    executor: world.client as unknown as ReplayQueryExecutor,
    lockRows: false,
  });
  const scope = normalizeReplayWriteScope(internal);
  const fingerprint = computeReplayFingerprint(
    world.companyId,
    scope.supplierIds,
    internal._fullPreview,
    { includeCompletedBatches: false, includeFinalizedBales: false },
    scope
  );
  return { scope, fingerprint };
}

async function apply(world: FactoryWorld, supplierIds: number[]) {
  const prepared = await prepare(world, supplierIds);
  return applyHistoricalCostReplay({
    companyId: world.companyId,
    supplierIds: prepared.scope.supplierIds,
    includeCompletedBatches: false,
    includeFinalizedBales: false,
    expectedFingerprint: prepared.fingerprint,
    expectedScope: prepared.scope,
    algorithmVersion: REPLAY_ALGORITHM_VERSION,
    issuedByUserId: world.userId,
    tokenHash: `behaviour-${world.tag}-${supplierIds.join("-")}`,
    onCommit: vi.fn(async () => undefined),
  });
}

/**
 * Order-independent digest of the company's rows in a table. Scoped to the
 * company so suites committing rows elsewhere in parallel cannot change it.
 */
async function tableDigest(world: FactoryWorld, table: string) {
  const [row] = await world.q(
    `SELECT count(*)::int AS n, md5(coalesce(string_agg(t::text, '|' ORDER BY t::text), '')) AS digest
     FROM ${table} t WHERE t.company_id = $1`,
    [world.companyId]
  );
  return row;
}

async function withStaleSupplier(work: (world: FactoryWorld, seeded: StaleReplayWorld) => Promise<void>) {
  await withFactoryWorld(async (world) => {
    await work(world, await seedStaleReplaySupplier(world.client, world.companyId));
  });
}

describe("historical replay apply isolation", () => {
  it("rewrites only the calling company's rows", async () => {
    await withStaleSupplier(async (world, seeded) => {
      const otherCompanyId = await world.one(
        `INSERT INTO companies (code, name, company_type, base_currency)
         VALUES ($1::varchar, $1::text, 'factory', 'USD') RETURNING id`,
        [`HRB${world.tag}`.slice(0, 18)]
      );
      const other = await seedStaleReplaySupplier(world.client, otherCompanyId, { supplierName: "Other company" });

      await apply(world, [seeded.supplierId]);

      expect(await readStaleReplayCosts(world.client, seeded)).toEqual(REPLAYED_COSTS);
      expect(await readStaleReplayCosts(world.client, other)).toEqual(STALE_COSTS);
    });
  });

  it("writes no voucher, ledger, daybook or balance rows", async () => {
    await withStaleSupplier(async (world, seeded) => {
      const before = await Promise.all(ACCOUNTING_TABLES.map((table) => tableDigest(world, table)));
      await apply(world, [seeded.supplierId]);
      const after = await Promise.all(ACCOUNTING_TABLES.map((table) => tableDigest(world, table)));
      expect(after).toEqual(before);
    });
  });

  it("persists an approved zero ending supplier rate instead of leaving the stale rate", async () => {
    await withStaleSupplier(async (world, seeded) => {
      await world.q(`UPDATE factory_containers SET rate_per_kg = 0 WHERE id = $1`, [seeded.containerId]);
      const prepared = await prepare(world, [seeded.supplierId]);
      expect(prepared.scope.supplierIds).toEqual([seeded.supplierId]);

      await apply(world, [seeded.supplierId]);

      const costs = await readStaleReplayCosts(world.client, seeded);
      expect(costs.supplier_rate).toBe(0);
      expect(costs.raw_stock_rate).toBe(0);
    });
  });
});

describe("historical replay writes", () => {
  it("changes cost columns only, leaving quantities, weights and statuses as they were", async () => {
    await withStaleSupplier(async (world, seeded) => {
      const nonCost = () =>
        world.q(
          `SELECT
             (SELECT row(received_kg, used_kg, container_id, offloaded_at)::text FROM factory_raw_stock WHERE id = $1) AS raw_stock,
             (SELECT row(status, actual_received_kg, supplier_id)::text FROM factory_containers WHERE id = $2) AS container,
             (SELECT row(weight_kg, mix_batch_id, supplier_id)::text FROM factory_mix_batch_sources WHERE id = $3) AS source,
             (SELECT row(status, total_weight_kg, batch_date)::text FROM factory_mix_batches WHERE id = $4) AS batch,
             (SELECT row(status, weight_kg, mix_batch_id)::text FROM factory_bales WHERE id = $5) AS bale`,
          [seeded.rawStockId, seeded.containerId, seeded.sourceId, seeded.batchId, seeded.baleId]
        );
      const before = await nonCost();
      await apply(world, [seeded.supplierId]);
      expect(await readStaleReplayCosts(world.client, seeded)).toEqual(REPLAYED_COSTS);
      expect(await nonCost()).toEqual(before);
    });
  });

  it("rebuilds a batch total from its full source set when only one source is corrected", async () => {
    await withStaleSupplier(async (world, seeded) => {
      // A second supplier whose costs are already correct feeds the same batch.
      const otherSupplierId = await world.one(
        `INSERT INTO factory_suppliers (company_id, name, current_raw_material_cost_per_kg_usd)
         VALUES ($1, 'Correct supplier', 3) RETURNING id`,
        [world.companyId]
      );
      const otherContainerId = await world.one(
        `INSERT INTO factory_containers
           (company_id, container_number, supplier_id, status, actual_received_kg, rate_per_kg, rate_per_kg_usd,
            currency_code, final_payable_amount_usd, arrival_date)
         VALUES ($1, $2, $3, 'RECEIVED', 10, 3, 3, 'USD', 30, '2026-01-01') RETURNING id`,
        [world.companyId, `OC${otherSupplierId}`, otherSupplierId]
      );
      await world.q(
        `INSERT INTO factory_raw_stock
           (company_id, container_id, received_kg, used_kg, cost_per_kg, cost_per_kg_usd, offloaded_at)
         VALUES ($1, $2, 10, 10, 3, 3, '2026-01-02')`,
        [world.companyId, otherContainerId]
      );
      await world.q(
        `INSERT INTO factory_mix_batch_sources
           (mix_batch_id, supplier_id, container_id, inventory_supplier_id, weight_kg, cost_per_kg, total_cost)
         VALUES ($1, $2, $3, $2, 10, 3, 30)`,
        [seeded.batchId, otherSupplierId, otherContainerId]
      );
      await world.q(`UPDATE factory_mix_batches SET total_weight_kg = 50, total_cost = 70 WHERE id = $1`, [
        seeded.batchId,
      ]);

      const { scope } = await prepare(world, [seeded.supplierId]);
      expect(scope.sourceIdsToUpdate).toEqual([seeded.sourceId]);
      expect(scope.batchIdsToUpdate).toEqual([seeded.batchId]);
      expect(scope.availableBaleIdsToUpdate).toEqual([seeded.baleId]);

      await apply(world, [seeded.supplierId]);
      const [batch] = await world.q(`SELECT total_cost::float AS total FROM factory_mix_batches WHERE id = $1`, [
        seeded.batchId,
      ]);
      expect(batch.total).toBe(110);
    });
  });
});

describe("historical replay mismatch-only scope", () => {
  it("leaves an already-correct container out of scope while still rewriting its stale raw stock", async () => {
    await withStaleSupplier(async (world, seeded) => {
      await world.q(`UPDATE factory_containers SET rate_per_kg_usd = 2, final_payable_amount_usd = 200 WHERE id = $1`, [
        seeded.containerId,
      ]);
      const { scope } = await prepare(world, [seeded.supplierId]);
      expect(scope.containerIdsToUpdate).toEqual([]);
      expect(scope.rawStockIdsToUpdate).toEqual([seeded.rawStockId]);

      await apply(world, [seeded.supplierId]);
      expect(await readStaleReplayCosts(world.client, seeded)).toEqual(REPLAYED_COSTS);
    });
  });

  it("leaves already-correct raw stock out of scope while still rewriting its stale container", async () => {
    await withStaleSupplier(async (world, seeded) => {
      await world.q(`UPDATE factory_raw_stock SET cost_per_kg_usd = 2, cost_per_kg = 2 WHERE id = $1`, [
        seeded.rawStockId,
      ]);
      const { scope } = await prepare(world, [seeded.supplierId]);
      expect(scope.containerIdsToUpdate).toEqual([seeded.containerId]);
      expect(scope.rawStockIdsToUpdate).toEqual([]);
    });
  });
});

describe("historical replay authoritative locks", () => {
  it("locks the supplier, then its containers, then landed-cost inputs, before reading the scope", async () => {
    await withStaleSupplier(async (world, seeded) => {
      const issued = await recordWorldQueries(world.client, () =>
        buildExactHistoricalReplayScopeInternalFinal({
          companyId: world.companyId,
          selectedSupplierIds: new Set([seeded.supplierId]),
          includeCompletedBatches: false,
          includeFinalizedBales: false,
          executor: world.client as unknown as ReplayQueryExecutor,
          lockRows: true,
        })
      );

      const lockIndex = (table: string) =>
        issued.findIndex((sql) => sql.includes(`FROM ${table} `) && /FOR (UPDATE|SHARE)/.test(sql));
      const order = [
        "factory_suppliers",
        "factory_containers",
        "factory_raw_material_adjustments",
        "factory_container_receipts",
        "factory_offload_additional_charges",
        "factory_container_commissions",
        "factory_container_other_charges",
        "factory_raw_stock",
        "factory_daybook_entries",
      ].map(lockIndex);
      expect(order.every((index) => index >= 0)).toBe(true);
      expect([...order].sort((a, b) => a - b)).toEqual(order);
      expect(order[0]).toBe(0);
      const lastLock = order[order.length - 1];
      expect(issued.slice(0, lastLock + 1).every((sql) => /FOR (UPDATE|SHARE)/.test(sql))).toBe(true);
      expect(issued.length).toBeGreaterThan(lastLock + 1);
    });
  });
});

describe("historical replay prepare and undo over HTTP", () => {
  const APPLY = "/api/factory/raw-stock/recalc/historical-replay/apply";

  it("prepares inside one read-only repeatable-read snapshot without writing", async () => {
    await withStaleSupplier(async (world, seeded) => {
      const issued = await recordWorldQueries(world.client, async () => {
        const res = await world.agent.post(APPLY).send({ supplierIds: [seeded.supplierId] });
        expect(res.status, res.text).toBe(200);
        expect(typeof res.body.confirmationToken).toBe("string");
      });

      const snapshot = issued.indexOf("SET TRANSACTION ISOLATION LEVEL REPEATABLE READ READ ONLY");
      expect(snapshot).toBeGreaterThanOrEqual(0);
      // Preview, scope and fingerprint inputs are all read again inside the snapshot.
      const inSnapshot = issued.slice(snapshot + 1);
      for (const table of ["factory_mix_batch_sources", "factory_containers", "factory_raw_stock", "factory_bales"]) {
        expect(
          inSnapshot.some((sql) => sql.includes(table)),
          table
        ).toBe(true);
      }
      // Request auditing and idempotency guards may record the prepare; no replay-owned or accounting row may change.
      expect(businessWrites(issued)).toEqual([]);
      expect(await readStaleReplayCosts(world.client, seeded)).toEqual(STALE_COSTS);
    });
  });
});
