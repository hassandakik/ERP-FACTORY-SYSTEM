/** Raw-stock cost repair and reversal: refused, failed and repeated requests leave the costs alone. */
import { afterEach, describe, expect, it, vi } from "vitest";

import { signRepairToken } from "../server/services/factory/repairToken";
import { applyRawStockRecalc } from "../server/services/factory/raw-stock-recalc";
import { STALE_COSTS, readStaleReplayCosts, seedStaleReplaySupplier } from "./helpers/historicalReplayFixture";
import { DAY, failStatements, stockRows } from "./helpers/money99bStock";
import { withFactoryWorld, type FactoryWorld } from "./helpers/rolledBackFactoryApp";
import { expectReplies, ok } from "./helpers/routeReplies";

afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

const RECALC = "/api/factory/raw-stock/recalc";
const REPLAY = `${RECALC}/historical-replay`;
const EVIDENCE = "Signed transfer note TN-41 values the stock at 3 USD per kg.";

/** An offloaded 1000 kg container at 5 USD per kg whose raw stock still carries 3. */
async function mispriced(w: FactoryWorld, over: Record<string, unknown> = {}) {
  const s = await stockRows(w);
  const company_id = w.companyId;
  const supplier_id = await s.insert("factory_suppliers", { company_id, name: `Rags ${over.container_number ?? ""}` });
  const container = await s.insert("factory_containers", {
    company_id,
    container_number: `${w.tag}-C`,
    supplier_id,
    currency_code: "USD",
    fx_rate_to_usd: 1,
    fx_rate_to_usd_offload: 1,
    fx_rate_confirmed: true,
    status: "OFFLOADED",
    actual_received_kg: 1000,
    rate_per_kg: 5,
    rate_per_kg_usd: 5,
    final_payable_amount: 5000,
    final_payable_amount_usd: 5000,
    ...over,
  });
  const row = {
    company_id,
    container_id: container,
    received_kg: 1000,
    used_kg: 0,
    cost_per_kg: 3,
    cost_per_kg_usd: 3,
  };
  const rawStock = await s.insert("factory_raw_stock", row);
  const cost = async () =>
    (await w.q("SELECT cost_per_kg_usd::float8 AS c FROM factory_raw_stock WHERE id = $1", [rawStock]))[0].c;
  return { ...s, supplier_id, container, rawStock, cost };
}

/** The signing secret is missing, as on a badly configured production server. */
async function withoutSigningSecret(work: () => Promise<void>) {
  vi.stubEnv("NODE_ENV", "production");
  vi.stubEnv("SESSION_SECRET", "");
  try {
    await work();
  } finally {
    vi.unstubAllEnvs();
  }
}

const expired = (w: FactoryWorld) =>
  signRepairToken({ companyId: w.companyId, userId: w.userId, expiresAt: Date.now() - 1000 });

describe("container cost recalculation", () => {
  it("an expired, forged or unsigned approval reprices nothing", () =>
    withFactoryWorld(async (w) => {
      const s = await mispriced(w);
      const containerIds = [s.container];
      const refused = async (path: string, scope: object, code: string, confirmationToken: string) => {
        const res = await w.agent.post(`${RECALC}/${path}`).send({ ...scope, confirm: true, confirmationToken });
        expect([res.status, res.body.code], res.text).toEqual([400, code]);
      };
      for (const [path, scope] of [
        ["apply", { containerIds }],
        ["zero-cost-sources/apply", { sourceIds: [1] }],
      ] as const) {
        await refused(path, scope, "TOKEN_EXPIRED", expired(w));
        await refused(path, scope, "INVALID_TOKEN", "forged");
      }
      await withoutSigningSecret(async () => {
        for (const [path, scope] of [
          ["apply", { containerIds }],
          ["zero-cost-sources/apply", { sourceIds: [1] }],
          ["partial-offload-scan/apply", {}],
        ] as const) {
          const res = await w.agent.post(`${RECALC}/${path}`).send(scope);
          expect([res.status, res.body.code ?? res.body.count], `${path} ${res.text}`).toEqual(
            path.startsWith("partial") ? [200, 0] : [500, "REPAIR_TOKEN_MISCONFIGURED"]
          );
        }
      });
      expect(await s.cost()).toBe(3);
    }));

  it("the repair stays applied when only its undo record cannot be stored", () =>
    withFactoryWorld(async (w) => {
      const s = await mispriced(w);
      const containerIds = [s.container];
      const { confirmationToken } = await ok(w, "post", `${RECALC}/apply`, { containerIds });
      const recover = failStatements(w, /INSERT INTO factory_recalc_undo_log/);
      const applied = await ok(w, "post", `${RECALC}/apply`, { containerIds, confirm: true, confirmationToken });
      recover();
      expect(applied.results).toEqual([expect.objectContaining({ containerId: s.container, applied: true })]);
      expect(await s.cost()).toBe(5);
    }));

  it("a database fault is reported by every repair screen", () =>
    withFactoryWorld(async (w) => {
      const s = await mispriced(w);
      const recover = failStatements(w, /from "factory_(containers|mix_batch_sources|suppliers)"/i);
      await expectReplies(w, [
        ["post", `${RECALC}/apply`, { containerIds: [s.container] }, 500],
        ["post", `${RECALC}/mix-batches-preview`, { containerIds: [s.container] }, 500],
        ["post", `${RECALC}/zero-cost-sources/apply`, { sourceIds: [1] }, 500],
        ["post", `${RECALC}/partial-offload-scan/apply`, {}, 500],
      ]);
      recover();
      expect(await s.cost()).toBe(3);
    }));

  it("containers that are foreign, closed, without a rate or without kilograms are skipped with the reason", () =>
    withFactoryWorld(async (w) => {
      const closed = await mispriced(w, { status: "CLOSED" });
      const empty = await mispriced(w, { container_number: "EMPTY", actual_received_kg: 0 });
      const noRate = await mispriced(w, {
        container_number: "NORATE",
        currency_code: "EUR",
        fx_rate_to_usd: null,
        fx_rate_to_usd_offload: null,
        fx_rate_confirmed: false,
      });
      const ids = [2_000_000_000, closed.container, empty.container, noRate.container];
      const results = await applyRawStockRecalc(w.companyId, ids);
      expect(results.map((row) => [row.containerId, row.applied, row.skippedReason])).toEqual([
        [ids[0], false, expect.stringContaining("not found for this company")],
        [ids[1], false, expect.stringContaining("Container status is CLOSED")],
        [ids[2], false, expect.stringContaining("No received kg")],
        [ids[3], false, expect.stringContaining("FX rate is unresolved")],
      ]);
      for (const row of [closed, empty, noRate]) expect(await row.cost()).toBe(3);
    }));
});

describe("receipts and offloads", () => {
  it("a receipt is lowered only to what was already used, and its commission leaves with it", () =>
    withFactoryWorld(async (w) => {
      const s = await mispriced(w);
      const url = `/api/factory/raw-stock/receipts/${s.rawStock}`;
      await w.q("UPDATE factory_raw_stock SET used_kg = 40, commission_amount = 10 WHERE id = $1", [s.rawStock]);
      await expectReplies(w, [
        ["patch", url, { receivedKg: 39 }, 400, /40.000 kg used/],
        ["delete", url, {}, 400, /40.000 kg have already been used/],
      ]);
      const recover = failStatements(w, /update "factory_raw_stock"/i);
      await expectReplies(w, [["patch", url, { receivedKg: 50 }, 500]]);
      recover();
      await ok(w, "patch", url, { receivedKg: 40 });
      await w.q("UPDATE factory_raw_stock SET used_kg = 0 WHERE id = $1", [s.rawStock]);
      await s.insert("factory_daybook_entries", {
        company_id: w.companyId,
        tx_type: "OFFLOAD_RAW_STOCK",
        reference_id: s.rawStock,
        tx_date: DAY,
        description: "Offload",
      });
      await ok(w, "delete", url, {});
      const after = await w.q(
        `SELECT received_kg::float8 AS kg, deleted_at IS NOT NULL AS gone,
                (SELECT count(*)::int FROM factory_daybook_entries d
                  WHERE d.reference_id = r.id AND d.tx_type = 'OFFLOAD_RAW_STOCK' AND d.company_id = r.company_id) AS daybook
           FROM factory_raw_stock r WHERE id = $1`,
        [s.rawStock]
      );
      expect(after).toEqual([{ kg: 40, gone: true, daybook: 0 }]);
    }));

  it("an offload already mixed into a batch cannot be reversed; the same request twice reverses once", () =>
    withFactoryWorld(async (w) => {
      const s = await mispriced(w);
      const url = `/api/factory/containers/${s.container}/reverse-offload`;
      const mix_batch_id = await s.insert("factory_mix_batches", {
        company_id: w.companyId,
        batch_code: "MB-1",
        used_kg: 10,
      });
      await s.insert("factory_mix_batch_sources", {
        mix_batch_id,
        container_id: s.container,
        supplier_id: s.supplier_id,
        weight_kg: 10,
      });
      await expectReplies(w, [["post", url, {}, 400, /consumed in mix batch\(es\) MB-1/]]);
      await w.q("DELETE FROM factory_mix_batch_sources WHERE mix_batch_id = $1", [mix_batch_id]);
      const recover = failStatements(w, /delete from "factory_raw_stock"/i);
      await expectReplies(w, [["post", url, {}, 500]]);
      recover();
      expect(await s.cost()).toBe(3);
      const send = { clientRequestId: `${w.tag}-reverse-1` };
      expect((await ok(w, "post", url, send)).message).toMatch(/reversed successfully/);
      expect(await w.q("SELECT id FROM factory_raw_stock WHERE id = $1", [s.rawStock])).toEqual([]);
      expect(await ok(w, "post", url, send)).toMatchObject({ replayed: true });
      await expectReplies(w, [["post", url, {}, 400, /Only OFFLOADED or PARTIALLY_RECEIVED/]]);
      const plain = await mispriced(w, { container_number: "PLAIN" });
      await ok(w, "post", `/api/factory/containers/${plain.container}/reverse-offload`, {});
      expect(await w.q("SELECT id FROM factory_raw_stock WHERE id = $1", [plain.rawStock])).toEqual([]);
    }));
});

describe("historical replay guards", () => {
  it("a fault while preparing or classifying is reported and changes nothing", () =>
    withFactoryWorld(async (w) => {
      const s = await stockRows(w);
      await expectReplies(w, [["post", `${REPLAY}/apply`, { supplierIds: [1] }, 409]]);
      const seeded = await seedStaleReplaySupplier(w.client, w.companyId);
      const adjustment = await s.insert("factory_raw_material_adjustments", {
        company_id: w.companyId,
        supplier_id: seeded.supplierId,
        type: "ADD",
        kg: 10,
        cost_per_kg: 3,
        currency_code: "USD",
        date: "2026-01-03",
      });
      const classify = { valuationBasis: "VALUED_TRANSFER", basisEvidence: EVIDENCE };
      const recover = failStatements(w, /UPDATE factory_raw_material_adjustments|FROM factory_suppliers/i);
      await expectReplies(w, [
        ["patch", `${REPLAY}/adjustments/0/valuation-basis`, classify, 400],
        ["patch", `${REPLAY}/adjustments/${adjustment}/valuation-basis`, classify, 500],
        ["post", `${REPLAY}/apply`, { supplierIds: [seeded.supplierId] }, 500],
      ]);
      recover();
      const basis = await w.q("SELECT valuation_basis FROM factory_raw_material_adjustments WHERE id = $1", [
        adjustment,
      ]);
      expect(basis).toEqual([{ valuation_basis: "QUANTITY_ONLY" }]);
      expect(await readStaleReplayCosts(w.client, seeded)).toEqual(STALE_COSTS);
    }));

  it("a supplier timeline that needs review stops the whole company", () =>
    withFactoryWorld(async (w) => {
      const seeded = await seedStaleReplaySupplier(w.client, w.companyId);
      await w.q("UPDATE factory_raw_stock SET used_kg = 90 WHERE id = $1", [seeded.rawStockId]);
      const res = await w.agent.post(`${REPLAY}/apply`).send({ supplierIds: [seeded.supplierId] });
      expect(res.status, res.text).toBe(409);
      expect(res.body.code).toMatch(/UNSAFE_SUPPLIERS|SAFETY_GATES_FAILED/);
      expect(await readStaleReplayCosts(w.client, seeded)).toEqual(STALE_COSTS);
    }));
});
