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

/** Order-independent digest of every row in a table, visible inside the world transaction. */
async function tableDigest(world: FactoryWorld, table: string) {
  const [row] = await world.q(
    `SELECT count(*)::int AS n, md5(coalesce(string_agg(t::text, '|' ORDER BY t::text), '')) AS digest FROM ${table} t`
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
      const issued: string[] = [];
      const recording: ReplayQueryExecutor = {
        query: ((text: string, params?: unknown[]) => {
          issued.push(text.replace(/\s+/g, " "));
          return world.client.query(text, params as unknown[]);
        }) as ReplayQueryExecutor["query"],
      };
      await buildExactHistoricalReplayScopeInternalFinal({
        companyId: world.companyId,
        selectedSupplierIds: new Set([seeded.supplierId]),
        includeCompletedBatches: false,
        includeFinalizedBales: false,
        executor: recording,
        lockRows: true,
      });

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
      const issued: string[] = [];
      const patched = world.client as unknown as { query: (...args: unknown[]) => unknown };
      const original = patched.query;
      patched.query = (text: unknown, ...rest: unknown[]) => {
        const sql = typeof text === "string" ? text : (text as { text?: string } | null)?.text;
        if (sql) issued.push(sql.replace(/\s+/g, " ").trim());
        return original.call(world.client, text, ...rest);
      };
      try {
        const res = await world.agent.post(APPLY).send({ supplierIds: [seeded.supplierId] });
        expect(res.status, res.text).toBe(200);
        expect(typeof res.body.confirmationToken).toBe("string");
      } finally {
        patched.query = original;
      }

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
      const writes = issued.filter((sql) => /^(INSERT|UPDATE|DELETE)\b/i.test(sql));
      expect(
        writes.filter((sql) => /\b(factory_\w+|vouchers|voucher_entries|ledger_accounts|customer_balances)\b/.test(sql))
      ).toEqual([]);
      expect(await readStaleReplayCosts(world.client, seeded)).toEqual(STALE_COSTS);
    });
  });
});
