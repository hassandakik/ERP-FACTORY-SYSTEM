/** Rules behind the raw-stock repair screens: undo snapshots, replies after an offload charge, dangerous input, rates. */
import { afterEach, describe, expect, it, vi } from "vitest";
import express from "express";
import request from "supertest";

import { pool } from "../server/db";
import { postOffloadReconciliationMiddleware } from "../server/routes/factory/raw-stock/postOffloadReconciliationMiddleware";
import {
  EXACT_UNDO_KIND,
  parseExactUndoEnvelope,
  restoreExactReplayCosts,
} from "../server/routes/factory/raw-stock/restoreExactReplayCosts";
import { readCurrentNetPosition } from "../server/routes/factory/raw-stock/historicalReplayGuardRoutesHelpers";
import { offloadCommission } from "../server/services/factory/rawStockOffload/offloadCurrencyAmounts";
import { requireRawStockSensitiveInput } from "../server/services/security/rawStockSensitiveInputGuard";
import { toMoney } from "../server/lib/money";
import { DAY, failStatements, stockRows } from "./helpers/money99bStock";
import { withFactoryWorld, type FactoryWorld } from "./helpers/rolledBackFactoryApp";
import { ok } from "./helpers/routeReplies";

afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

const SCOPE = {
  supplierIds: [2, 1, 2],
  containerIdsToUpdate: [],
  rawStockIdsToUpdate: [],
  sourceIdsToUpdate: [],
  batchIdsToUpdate: [],
  availableBaleIdsToUpdate: [],
  finalizedBaleIdsToUpdate: [],
  blockedBatches: [{ batchId: 9, batchCode: "MB-9", reasons: ["late", "early", "late"] }],
};
const ENVELOPE = {
  kind: EXACT_UNDO_KIND,
  algorithmVersion: "V",
  fingerprint: "F",
  includeCompletedBatches: true,
  includeFinalizedBales: false,
  scope: SCOPE,
  baleIds: [3],
  before: {},
  after: {},
};

describe("undo of a historical replay", () => {
  it("reads a whole snapshot, ids and reasons once each and in order", () => {
    expect(parseExactUndoEnvelope(ENVELOPE)?.scope).toMatchObject({
      supplierIds: [1, 2],
      blockedBatches: [{ batchId: 9, batchCode: "MB-9", reasons: ["early", "late"] }],
    });
    expect(parseExactUndoEnvelope({ ...ENVELOPE, kind: "OTHER" })).toBeNull();
  });

  it("refuses a snapshot with a missing list or an unreadable blocked batch", () => {
    const blocked = (row: unknown) => ({ ...SCOPE, blockedBatches: [row] });
    for (const scope of [
      null,
      { ...SCOPE, supplierIds: [0] },
      { ...SCOPE, blockedBatches: "none" },
      blocked(null),
      blocked({ batchId: 1.5, batchCode: "X", reasons: [] }),
      blocked({ batchId: 1, batchCode: "X", reasons: [1] }),
    ])
      expect(() => parseExactUndoEnvelope({ ...ENVELOPE, scope }), JSON.stringify(scope)).toThrow(/malformed/);
  });

  it("stops when a container of the snapshot is no longer there", () =>
    withFactoryWorld(async (w) => {
      const containers = [{ id: 2_000_000_000, ratePerKgUsd: "1", finalPayableAmountUsd: "1" }];
      const parsed = parseExactUndoEnvelope({ ...ENVELOPE, before: { containers } });
      if (!parsed) throw new Error("snapshot was refused");
      await expect(restoreExactReplayCosts(pool, w.companyId, parsed.before)).rejects.toMatchObject({
        code: "HISTORICAL_REPLAY_UNDO_SCOPE_VIOLATION",
        message: expect.stringContaining("container 2000000000"),
      });
    }));
});

describe("projected net position", () => {
  const read = () => readCurrentNetPosition(Object.assign(Object.create(express.request), { headers: {} }));
  it("uses the reported figure and leaves it unknown rather than guess", async () => {
    vi.stubEnv("PORT", "5000");
    const answer = vi.spyOn(globalThis, "fetch");
    answer.mockResolvedValueOnce(Response.json({ netPosition: "12.5" }));
    expect(await read()).toBe(12.5);
    answer.mockResolvedValueOnce(Response.json({ netPosition: "unknown" }));
    expect(await read()).toBeNull();
    answer.mockResolvedValueOnce(new Response("", { status: 401 }));
    expect(await read()).toBeNull();
    vi.stubEnv("PORT", "0");
    expect(await read()).toBeNull();
    expect(answer).toHaveBeenCalledTimes(3);
  });
});

describe("reply after a post-offload charge", () => {
  const reply = async (path: string, status: number, session: object, body: object) => {
    const app = express();
    app.use((req, _res, next) => {
      Object.assign(req, { session });
      next();
    });
    app.use(postOffloadReconciliationMiddleware);
    app.post(path, (_req, res) => {
      res.status(status).json(body);
    });
    return (await request(app).post(path)).body;
  };
  const charges = (container: number) => `/api/factory/containers/${container}/post-offload-charges`;

  it("says the charge needs repair when it cannot be checked, and why", () =>
    withFactoryWorld(async (w) => {
      const saved = { message: "Saved", chargeId: 5 };
      const nobody = await reply(charges(7), 200, {}, saved);
      expect(nobody).toMatchObject({
        chargeId: 5,
        postOffloadRepairRequired: true,
        historicalRepairRequired: true,
        accountingReconciled: false,
        reportsReconciled: false,
        message: expect.stringMatching(/^Saved\. .*requires repair\.$/),
        postOffloadReconciliation: { status: "failed", containerId: 7, chargeId: 5 },
      });
      expect(nobody.postOffloadReconciliation.issues[0]).toContain("missing company or container identity");
      const recover = failStatements(w, /factory_/, "No answer");
      const fault = await reply(charges(7), 200, { factoryCompanyId: w.companyId }, saved);
      recover();
      expect(fault.postOffloadReconciliation.status).toBe("failed");
    }));

  it("leaves refusals and other pages as they are", async () => {
    expect(await reply(charges(7), 400, {}, { message: "No" })).toEqual({ message: "No" });
    expect(await reply("/api/factory/containers/7", 200, {}, { message: "Yes" })).toEqual({ message: "Yes" });
  });
});

describe("approved repair input", () => {
  it("refuses repeated ids and rates that name no source or are not a price", () =>
    withFactoryWorld(async () => {
      const app = express();
      app.use(express.json());
      app.post(/.*/, requireRawStockSensitiveInput, (_req, res) => {
        res.json({ passed: true });
      });
      const path = "/api/factory/raw-stock/recalc/zero-cost-sources/apply";
      const sent = { reason: "Correct the cost of the source", idempotencyKey: "zero-cost:company:1" };
      const status = async (body: object) =>
        (
          await request(app)
            .post(path)
            .send({ ...sent, ...body })
        ).status;
      expect(await status({ sourceIds: [1, 2], manualRates: { 1: 2.5 } })).toBe(200);
      expect(await status({ sourceIds: [1, 1] })).toBe(400);
      expect(await status({ sourceIds: [1], manualRates: { 1: 2, 2: 3 } })).toBe(400);
      expect(await status({ sourceIds: [1], manualRates: { 2: 3 } })).toBe(400);
      expect(await status({ sourceIds: [1], manualRates: { 1: 0 } })).toBe(400);
      expect(await status({ sourceIds: [1], manualRates: [2] })).toBe(400);
    }));

  it("refuses the request when the refusal itself cannot be recorded", () =>
    withFactoryWorld(async (w) => {
      const app = express();
      app.use(express.json());
      app.post(/.*/, requireRawStockSensitiveInput);
      const recover = failStatements(w, /insert into "/i);
      const res = await request(app).post("/api/factory/raw-stock/recalc/undo").send({ undoLogId: "x" });
      recover();
      expect([res.status, res.body.message]).toEqual([500, "Security audit unavailable"]);
    }));
});

describe("offload commission in another currency", () => {
  const commission = (w: FactoryWorld, currencyCode: string) =>
    offloadCommission({
      companyId: w.companyId,
      containerId: 1,
      container: { totalKg: "100" },
      currencyCode: "EUR",
      fxRate: 1.1,
      offloadDate: DAY,
      declaredKg: "100",
      dReceivedKg: toMoney(100),
      baseCostPerKg: "1",
      commission: { personName: "Agent", commissionRate: "2", currencyCode },
      freightVal: 0,
      otherChargesVal: 0,
      additionalChargesArr: [],
      dutyVal: 0,
      dutyStatus: "NONE",
      effectiveFreightSupplierId: null,
    });

  it("takes the container's rate in its currency and the recorded rate in any other, never a guess", () =>
    withFactoryWorld(async (w) => {
      expect(await commission(w, "eur")).toMatchObject({ commTotalVal: 200, commFxRateForUsd: 1.1 });
      expect(await commission(w, "GBP")).toMatchObject({
        ok: false,
        httpStatus: 409,
        body: { code: "FACTORY_FX_RATE_REQUIRED", currency: "GBP", documentDate: DAY },
      });
      const recover = failStatements(w, /q\.store/);
      expect(await commission(w, "GBP")).toMatchObject({
        ok: false,
        httpStatus: 400,
        body: { message: expect.stringContaining(`Cannot resolve FX rate for commission currency GBP on ${DAY}`) },
      });
      recover();
      const s = await stockRows(w);
      await s.insert("factory_fx_rates", {
        company_id: w.companyId,
        currency_code: "GBP",
        effective_date: "2026-05-01",
        rate_to_usd: "1.25",
        source: "manual",
      });
      const priced = await commission(w, "GBP");
      expect(priced).toMatchObject({ commFxRateForUsd: 1.25, commInsertValues: { fxRateToUsd: "1.25" } });
      if (priced.ok) expect(Number(priced.commInsertValues?.commissionTotalUsd)).toBe(250);
    }));
});

describe("raw stock list", () => {
  it("a supplier's reserved kilograms are not taken off its free stock a second time", () =>
    withFactoryWorld(async (w) => {
      const s = await stockRows(w);
      const company_id = w.companyId;
      const supplier_id = await s.insert("factory_suppliers", {
        company_id,
        name: "Rags",
        current_raw_material_cost_per_kg_usd: 2,
      });
      const container_id = await s.insert("factory_containers", {
        company_id,
        container_number: "RC-1",
        supplier_id,
        status: "OFFLOADED",
      });
      await s.insert("factory_raw_stock", { company_id, container_id, received_kg: 100, used_kg: 40, cost_per_kg: 2 });
      const mix_batch_id = await s.insert("factory_mix_batches", { company_id, batch_code: "MB-1", status: "ACTIVE" });
      await s.insert("factory_mix_batch_sources", { mix_batch_id, container_id, supplier_id, weight_kg: 40 });
      expect(await ok(w, "get", "/api/factory/raw-stock")).toEqual([
        expect.objectContaining({
          supplierId: supplier_id,
          remainingKg: "60.000",
          reservedKg: "40.000",
          freeKg: "60.000",
          valueRemainingUsd: "120.00",
        }),
      ]);
    }));
});
