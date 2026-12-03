/**
 * POST /api/factory/raw-stock/recalc/apply-all-safe
 * (server/routes/factory/raw-stock/recalc/fix-and-apply-all.ts): dry-run, then
 * a signed confirmation, in one rolled-back factory company per test.
 *
 * Pinned: a dry-run lists the containers whose raw stock is mispriced and signs
 * a token bound to exactly them and their recalc inputs; a confirmation without a token, with a forged or
 * expired token, with another user's token, with flags the token was not
 * issued for, or after the container changed is refused and nothing is
 * repriced; a valid confirmation reprices the raw stock, audits each container
 * and saves an undo snapshot.
 */
import { describe, expect, it } from "vitest";

import { withFactoryWorld, type FactoryWorld } from "./helpers/rolledBackFactoryApp";
import { REPAIR_TOKEN_TTL_MS, signRepairToken } from "../server/services/factory/repairToken";

const URL = "/api/factory/raw-stock/recalc/apply-all-safe";

/** An offloaded 1000 kg container at 5 USD/kg whose raw stock still carries 3 USD/kg. */
async function mispricedContainer(w: FactoryWorld) {
  const supplierId = await w.one(
    `INSERT INTO factory_suppliers (company_id, name) VALUES ($1, 'Lusaka Rags') RETURNING id`,
    [w.companyId]
  );
  const containerId = await w.one(
    `INSERT INTO factory_containers (company_id, container_number, supplier_id, currency_code, fx_rate_to_usd,
       fx_rate_to_usd_offload, fx_rate_confirmed, status, actual_received_kg, rate_per_kg, rate_per_kg_usd, freight,
       freight_currency_code, other_charges, commission_amount, duty_status, duty_amount, final_payable_amount,
       final_payable_amount_usd)
     VALUES ($1, $2, $3, 'USD', 1, 1, true, 'OFFLOADED', 1000, 5, 5, 0, 'USD', 0, 0, 'NONE', 0, 5000, 5000)
     RETURNING id`,
    [w.companyId, `${w.tag}-SAFE`, supplierId]
  );
  await w.q(
    `INSERT INTO factory_raw_stock (company_id, container_id, received_kg, used_kg, cost_per_kg, cost_per_kg_usd)
     VALUES ($1, $2, 1000, 0, 3, 3)`,
    [w.companyId, containerId]
  );
  return containerId;
}

const rawCost = async (w: FactoryWorld, containerId: number) =>
  Number(
    (await w.q(`SELECT cost_per_kg_usd::text AS c FROM factory_raw_stock WHERE container_id = $1`, [containerId]))[0].c
  );

const sideEffects = async (w: FactoryWorld) => ({
  audits: (
    await w.q(`SELECT 1 FROM audit_log WHERE company_id = $1 AND table_name = 'factory_raw_stock'`, [w.companyId])
  ).length,
  undo: (await w.q(`SELECT 1 FROM factory_recalc_undo_log WHERE company_id = $1`, [w.companyId])).length,
});

describe("raw stock recalc apply-all-safe", () => {
  it("refuses missing, forged, expired, foreign and mismatched tokens without repricing", () =>
    withFactoryWorld(async (w) => {
      const containerId = await mispricedContainer(w);
      const dryRun = await w.agent.post(URL).send({});
      expect(dryRun.status).toBe(200);
      expect(dryRun.body.summary.safeContainerIds).toEqual([containerId]);
      const token = dryRun.body.confirmationToken as string;

      const otherAdmin = await w.agentFor("Admin");
      const foreignToken = (await otherAdmin.post(URL).send({})).body.confirmationToken as string;
      const expired = signRepairToken({
        companyId: w.companyId,
        safeContainerIds: [containerId],
        userId: w.userId,
        expiresAt: Date.now() - 1000,
      });
      const cases: [Record<string, unknown>, string][] = [
        [{ confirm: true }, "MISSING_TOKEN"],
        [{ confirm: true, confirmationToken: "not-a-token" }, "INVALID_TOKEN"],
        [{ confirm: true, confirmationToken: expired }, "EXPIRED_TOKEN"],
        [{ confirm: true, confirmationToken: foreignToken }, "INVALID_TOKEN"],
        [{ confirm: true, confirmationToken: token, includeHistoricalContainers: true }, "INVALID_TOKEN"],
        [{ confirm: true, confirmationToken: token, includeCompletedBatches: true }, "INVALID_TOKEN"],
      ];
      for (const [body, code] of cases) {
        const res = await w.agent.post(URL).send(body);
        expect(res.status, JSON.stringify(body)).toBe(400);
        expect(res.body.code, JSON.stringify(body)).toBe(code);
      }
      // A token issued for another company is also refused.
      const otherCompanyToken = signRepairToken({
        companyId: w.companyId + 1,
        safeContainerIds: [containerId],
        userId: w.userId,
        expiresAt: Date.now() + REPAIR_TOKEN_TTL_MS,
      });
      expect((await w.agent.post(URL).send({ confirm: true, confirmationToken: otherCompanyToken })).body.code).toBe(
        "INVALID_TOKEN"
      );
      // A token that names no scope flags was issued for the default scope only.
      const unscoped = signRepairToken({
        companyId: w.companyId,
        safeContainerIds: [containerId],
        userId: w.userId,
        expiresAt: Date.now() + REPAIR_TOKEN_TTL_MS,
      });
      for (const flag of ["includeHistoricalContainers", "includeCompletedBatches"]) {
        const res = await w.agent.post(URL).send({ confirm: true, confirmationToken: unscoped, [flag]: true });
        expect(res.body.code, flag).toBe("INVALID_TOKEN");
      }
      expect(await rawCost(w, containerId)).toBe(3);
      expect(await sideEffects(w)).toEqual({ audits: 0, undo: 0 });
    }));

  it("refuses a confirmation once the container changed after the dry-run", () =>
    withFactoryWorld(async (w) => {
      const containerId = await mispricedContainer(w);
      const token = (await w.agent.post(URL).send({})).body.confirmationToken as string;
      await w.q(
        `UPDATE factory_containers SET rate_per_kg = 6, updated_at = NOW() + interval '1 second' WHERE id = $1`,
        [containerId]
      );
      const res = await w.agent.post(URL).send({ confirm: true, confirmationToken: token });
      expect(res.status).toBe(400);
      expect(res.body).toEqual({
        code: "STALE_TOKEN",
        message: `Container #${containerId} changed since the dry-run — re-run.`,
      });
      expect(await rawCost(w, containerId)).toBe(3);
      expect((await sideEffects(w)).undo).toBe(0);
    }));

  it("reprices the raw stock, audits it and keeps an undo snapshot", () =>
    withFactoryWorld(async (w) => {
      const containerId = await mispricedContainer(w);
      const token = (await w.agent.post(URL).send({})).body.confirmationToken as string;
      const res = await w.agent.post(URL).send({ confirm: true, confirmationToken: token });
      expect(res.status).toBe(200);
      expect(res.body.dryRun).toBe(false);
      expect(res.body.results).toEqual([expect.objectContaining({ containerId, applied: true })]);
      expect(await rawCost(w, containerId)).toBe(5);
      expect(await sideEffects(w)).toEqual({ audits: 1, undo: 1 });
      const [undo] = await w.q(
        `SELECT username, container_count, container_numbers FROM factory_recalc_undo_log WHERE company_id = $1`,
        [w.companyId]
      );
      expect(undo).toEqual({ username: w.username, container_count: 1, container_numbers: [`${w.tag}-SAFE`] });
    }));

  it("signs nothing when no container is mispriced or the only one feeds supplier-priced sources", () =>
    withFactoryWorld(async (w) => {
      // With nothing mispriced there is nothing to sign.
      expect((await w.agent.post(URL).send({})).body).toMatchObject({ safeCount: 0, confirmationToken: null });
      const containerId = await mispricedContainer(w);
      const batchId = await w.one(
        `INSERT INTO factory_mix_batches (company_id, batch_code, status) VALUES ($1, $2, 'ACTIVE') RETURNING id`,
        [w.companyId, `${w.tag}-MB`]
      );
      // Supplier-priced sources are corrected through Historical Replay, never here.
      await w.q(
        `INSERT INTO factory_mix_batch_sources (mix_batch_id, container_id, supplier_id, weight_kg, cost_per_kg, total_cost)
         SELECT $1, id, supplier_id, 100, 3, 300 FROM factory_containers WHERE id = $2`,
        [batchId, containerId]
      );
      const res = await w.agent.post(URL).send({ includeHistoricalContainers: true });
      expect(res.status).toBe(200);
      expect(res.body).toMatchObject({ dryRun: true, safeCount: 0, confirmationToken: null });
      expect(await rawCost(w, containerId)).toBe(3);
    }));
});
