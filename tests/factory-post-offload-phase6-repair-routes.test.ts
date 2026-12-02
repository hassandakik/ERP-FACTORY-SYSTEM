/**
 * Post-offload Phase 6 readiness and repair over HTTP. Readiness diagnoses
 * the suppliers with post-offload charges read-only; a token-less repair call
 * returns a signed exact plan without writing; the reviewed token applies that
 * plan once through the exact replay engine with an undo log; finalized bales
 * are never repriced; a failed safety gate blocks the plan; a rejected apply
 * reports that nothing was committed; and every outcome is audited. Only
 * Admins and Developers may use either endpoint.
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { withFactoryWorld, type FactoryWorld } from "./helpers/rolledBackFactoryApp";
import {
  STALE_COSTS,
  readStaleReplayCosts,
  seedStaleReplaySupplier,
  type StaleReplayOptions,
  type StaleReplayWorld,
} from "./helpers/historicalReplayFixture";
import {
  HISTORICAL_REPLAY_APPLY_MODE_ENV,
  HISTORICAL_REPLAY_APPLY_MODE_VALUE,
  HISTORICAL_REPLAY_RELEASE_ID_ENV,
} from "../server/services/factory/historical-replay/productionReadinessV8";
import { closeTestServer } from "./setup";

const READINESS = "/api/factory/raw-stock/post-offload/readiness";
const REPAIR = "/api/factory/raw-stock/post-offload/repair";
const saved: Record<string, string | undefined> = {};

beforeAll(() => {
  for (const key of [HISTORICAL_REPLAY_APPLY_MODE_ENV, HISTORICAL_REPLAY_RELEASE_ID_ENV]) saved[key] = process.env[key];
  process.env[HISTORICAL_REPLAY_APPLY_MODE_ENV] = HISTORICAL_REPLAY_APPLY_MODE_VALUE;
  process.env[HISTORICAL_REPLAY_RELEASE_ID_ENV] = "phase6-coverage-release";
});

afterAll(() => {
  for (const [key, value] of Object.entries(saved)) {
    if (value === undefined) delete process.env[key];
    else process.env[key] = value;
  }
  closeTestServer();
});

/** A stale supplier whose container carries one post-offload charge. */
async function staleChargedSupplier(world: FactoryWorld, options: StaleReplayOptions = {}) {
  const seeded = await seedStaleReplaySupplier(world.client, world.companyId, options);
  await world.q(
    `INSERT INTO factory_offload_additional_charges
       (company_id, container_id, description, amount, currency_code, fx_rate_to_usd, fx_rate_confirmed)
     VALUES ($1, $2, 'Late duty', '10', 'USD', '1', true)`,
    [world.companyId, seeded.containerId]
  );
  return seeded;
}

const auditActions = async (world: FactoryWorld) =>
  (
    await world.q(
      `SELECT action FROM audit_log WHERE company_id = $1 AND action LIKE 'post_offload_phase6_%' ORDER BY id`,
      [world.companyId]
    )
  ).map((row) => row.action);

const quantities = (world: FactoryWorld, seeded: StaleReplayWorld) =>
  world.q(`SELECT received_kg, used_kg FROM factory_raw_stock WHERE id = $1`, [seeded.rawStockId]);

describe("post-offload Phase 6 readiness and repair", () => {
  it("diagnoses read-only, signs the exact plan, applies it once with an undo log, and audits each step", () =>
    withFactoryWorld(async (world) => {
      const seeded = await staleChargedSupplier(world);
      const kg = await quantities(world, seeded);

      const readiness = await world.agent.get(READINESS);
      expect(readiness.status, readiness.text).toBe(200);
      expect(readiness.body).toMatchObject({
        status: "repair_required",
        blockers: [],
        postOffloadSupplierIds: [seeded.supplierId],
        selectedSupplierIds: [seeded.supplierId],
        automaticRepairEligible: true,
        scope: { suppliers: 1, supplierRateChanges: 1, actualChangeRows: 6, finalizedBalesExcluded: 0 },
        // The charge was inserted without its daybook entry, which readiness reports.
        integrity: { activeCharges: 1, missingDaybookLinks: 1 },
      });

      const prepared = await world.agent.post(REPAIR).send({ supplierIds: [seeded.supplierId] });
      expect(prepared.status, prepared.text).toBe(200);
      expect(prepared.body).toMatchObject({ dryRun: true, status: "repair_required", expiresInMs: 900_000 });
      expect(prepared.body.frozenOptions).toMatchObject({
        includeCompletedBatches: true,
        includeFinalizedBales: false,
      });
      expect(typeof prepared.body.confirmationToken).toBe("string");
      expect(await readStaleReplayCosts(world.client, seeded)).toEqual(STALE_COSTS);

      const applied = await world.agent.post(REPAIR).send({ confirmationToken: prepared.body.confirmationToken });
      expect(applied.status, applied.text).toBe(200);
      expect(applied.body).toMatchObject({
        success: true,
        applied: { suppliersApplied: 1, rawStockRowsUpdated: 1, batchesUpdated: 1, balesUpdated: 1 },
      });
      expect(applied.body.reportQueryKeys).toEqual(
        expect.arrayContaining(["/api/factory/raw-stock", "/api/factory/bales"])
      );
      // The 10 USD charge on a 100 USD, 100 kg container moves every cost to 2.1/kg.
      expect(await readStaleReplayCosts(world.client, seeded)).toMatchObject({
        raw_stock_rate: 2.1,
        container_rate: 2.1,
        supplier_rate: 2.1,
        bale_total: 42,
      });
      const [undo] = await world.q(`SELECT operation_type FROM factory_recalc_undo_log WHERE id = $1`, [
        applied.body.undoLogId,
      ]);
      expect(undo.operation_type).toBe("HISTORICAL_REPLAY_EXACT");
      expect(await quantities(world, seeded)).toEqual(kg);

      // The token is single-use; the second attempt commits nothing and says so.
      const costs = await readStaleReplayCosts(world.client, seeded);
      const again = await world.agent.post(REPAIR).send({ confirmationToken: prepared.body.confirmationToken });
      expect(again.status).toBeGreaterThanOrEqual(400);
      expect(again.body).toMatchObject({
        success: false,
        repairCommitted: false,
        transactionRolledBack: true,
        partialChanges: false,
      });
      expect(await readStaleReplayCosts(world.client, seeded)).toEqual(costs);

      expect(await auditActions(world)).toEqual([
        "post_offload_phase6_readiness_inspected",
        "post_offload_phase6_preview_generated",
        // Written inside the repair transaction, then confirmed after verification.
        "post_offload_phase6_applied",
        "post_offload_phase6_verified",
        "post_offload_phase6_failed",
      ]);
    }));

  it("never reprices a sold bale: the automatic repair is blocked instead", () =>
    withFactoryWorld(async (world) => {
      const seeded = await staleChargedSupplier(world, { baleStatus: "SOLD" });
      const prepared = await world.agent.post(REPAIR).send({ supplierIds: [seeded.supplierId] });
      expect(prepared.status, prepared.text).toBe(200);
      expect(prepared.body, JSON.stringify(prepared.body.readiness?.blockers)).toMatchObject({
        status: "blocked",
        confirmationToken: null,
      });
      expect(prepared.body.readiness.blockers.length).toBeGreaterThan(0);
      expect(await readStaleReplayCosts(world.client, seeded)).toEqual(STALE_COSTS);
    }));

  it("blocks the plan and issues no token while a replay safety gate fails", () =>
    withFactoryWorld(async (world) => {
      const seeded = await staleChargedSupplier(world);
      const adjustmentId = await world.one(
        `INSERT INTO factory_raw_material_adjustments (company_id, supplier_id, type, kg, cost_per_kg, currency_code, date)
         VALUES ($1, $2, 'ADD', 10, 3, 'USD', '2026-01-03') RETURNING id`,
        [world.companyId, seeded.supplierId]
      );
      await world.q(`UPDATE factory_raw_material_adjustments SET valuation_basis = NULL WHERE id = $1`, [adjustmentId]);

      const readiness = await world.agent.get(READINESS);
      expect(readiness.body.status).toBe("blocked");
      expect(readiness.body.blockers.length).toBeGreaterThan(0);
      const prepared = await world.agent.post(REPAIR).send({ supplierIds: [seeded.supplierId] });
      expect(prepared.status, prepared.text).toBe(200);
      expect(prepared.body.status).toBe("blocked");
      expect(prepared.body.confirmationToken ?? null).toBeNull();
      expect(await readStaleReplayCosts(world.client, seeded)).toEqual(STALE_COSTS);
      expect(await auditActions(world)).toContain("post_offload_phase6_blocked");
    }));

  it("refuses a forged token without writing and is closed to other roles", () =>
    withFactoryWorld(async (world) => {
      const seeded = await staleChargedSupplier(world);
      const forged = await world.agent.post(REPAIR).send({ confirmationToken: "not-a-real-token" });
      expect(forged.status).toBeGreaterThanOrEqual(400);
      expect(forged.body).toMatchObject({ success: false, repairCommitted: false, transactionRolledBack: true });
      expect(await readStaleReplayCosts(world.client, seeded)).toEqual(STALE_COSTS);

      const manager = await world.agentFor("Manager");
      expect((await manager.get(READINESS)).status).toBe(403);
      expect((await manager.post(REPAIR).send({ supplierIds: [seeded.supplierId] })).status).toBe(403);
    }));
});
