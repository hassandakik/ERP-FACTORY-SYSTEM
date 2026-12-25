/** Factory corrections: each repair, undo and delete is done once, on the record it names, or not at all. */
import { afterEach, describe, expect, it, vi } from "vitest";

import { registerRawStockRecalcUndoRoutes } from "../server/routes/factory/raw-stock/recalc/undo";
import { registerHistoricalReplayRoutesV4 } from "../server/routes/factory/raw-stock/registerHistoricalReplayRoutesV4";
import { rowInserter } from "./helpers/insertRow";
import { routeAlone, whileChanging, whileFailing } from "./helpers/money99aRoute";
import { expectReplies, factoryRate, ok } from "./helpers/routeReplies";
import { withFactoryWorld, type FactoryWorld } from "./helpers/rolledBackFactoryApp";

const DAY = "2026-05-04";
const RECALC = "/api/factory/raw-stock/recalc";
const CONTAINERS = "/api/factory/containers";

afterEach(() => {
  vi.unstubAllEnvs();
});

/** An offloaded 1000 kg container at 5 USD per kg whose raw stock still carries 3. */
async function mispriced(w: FactoryWorld) {
  const insert = rowInserter(w.one);
  const company_id = w.companyId;
  const supplier = await insert("factory_suppliers", { company_id, name: "Rags" });
  const container = await insert("factory_containers", {
    company_id,
    container_number: `${w.tag}C`,
    supplier_id: supplier,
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
  });
  const rawStock = await insert("factory_raw_stock", {
    company_id,
    container_id: container,
    received_kg: 1000,
    used_kg: 0,
    cost_per_kg: 3,
    cost_per_kg_usd: 3,
  });
  const cost = async () =>
    (await w.q("SELECT cost_per_kg_usd::float8 AS c FROM factory_raw_stock WHERE id = $1", [rawStock]))[0].c;
  return { insert, supplier, container, rawStock, cost };
}

const undoLog = (w: FactoryWorld, snapshot: object) =>
  rowInserter(w.one)("factory_recalc_undo_log", {
    company_id: w.companyId,
    description: "Repair",
    snapshot: JSON.stringify(snapshot),
  });

describe("the undo of a cost repair", () => {
  const exact = {
    kind: "HISTORICAL_REPLAY_EXACT_V1",
    scope: {
      supplierIds: [],
      containerIdsToUpdate: [],
      rawStockIdsToUpdate: [],
      sourceIdsToUpdate: [],
      batchIdsToUpdate: [],
      availableBaleIdsToUpdate: [],
      finalizedBaleIdsToUpdate: [],
      blockedBatches: [],
    },
    baleIds: [],
    algorithmVersion: "x",
    fingerprint: "x",
    includeCompletedBatches: false,
    includeFinalizedBales: false,
    before: {},
    after: {},
  };
  const undoWhile = (w: FactoryWorld, undoLogId: number, change: string) =>
    whileChanging(w, /pg_advisory_xact_lock\(9003/, [change, [undoLogId]], () =>
      routeAlone(w, (app) => {
        registerHistoricalReplayRoutesV4(app);
        registerRawStockRecalcUndoRoutes(app);
      })
        .post(`${RECALC}/undo`)
        .send({ undoLogId })
    );

  it("is refused when the same entry was undone, replaced or removed a moment earlier", () =>
    withFactoryWorld(async (w) => {
      const plain = { containers: [], rawStockRows: [], mixBatchSources: [], mixBatches: [], bales: [], suppliers: [] };
      const cases: [object, string, number, string][] = [
        [exact, "DELETE FROM factory_recalc_undo_log WHERE id = $1", 404, "Undo log entry not found"],
        [
          exact,
          `UPDATE factory_recalc_undo_log SET snapshot = '{"kind":"OTHER"}' WHERE id = $1`,
          409,
          "Undo log is not an exact historical replay snapshot",
        ],
        [plain, "DELETE FROM factory_recalc_undo_log WHERE id = $1", 404, "Undo log entry not found"],
        [
          plain,
          "UPDATE factory_recalc_undo_log SET undone_at = now() WHERE id = $1",
          400,
          "This recalculation has already been undone.",
        ],
      ];
      const s = await mispriced(w);
      for (const [snapshot, change, status, message] of cases) {
        const res = await undoWhile(w, await undoLog(w, snapshot), change);
        expect([res.status, res.body.message]).toEqual([status, message]);
      }
      expect(await s.cost()).toBe(3);
    }));

  it("is not needed for the repair of all safe containers to stay applied", () =>
    withFactoryWorld(async (w) => {
      const s = await mispriced(w);
      const url = `${RECALC}/apply-all-safe`;
      const { confirmationToken } = await ok(w, "post", url, {});
      const applied = await whileFailing(w, /INSERT INTO factory_recalc_undo_log/, () =>
        ok(w, "post", url, { confirm: true, confirmationToken })
      );
      expect(applied.results).toEqual([expect.objectContaining({ containerId: s.container, applied: true })]);
      expect(await s.cost()).toBe(5);
      expect(await w.q("SELECT id FROM factory_recalc_undo_log WHERE company_id = $1", [w.companyId])).toEqual([]);
    }));

  it("and the repair itself need a signing secret on a production server", () =>
    withFactoryWorld(async (w) => {
      const s = await mispriced(w);
      vi.stubEnv("NODE_ENV", "production");
      vi.stubEnv("SESSION_SECRET", "");
      const res = await w.agent.post(`${RECALC}/apply-all-safe`).send({});
      vi.unstubAllEnvs();
      expect([res.status, res.body.code]).toEqual([500, "REPAIR_TOKEN_MISCONFIGURED"]);
      expect(await s.cost()).toBe(3);
    }));
});

describe("a container's commission", () => {
  it("is converted at the container's own rate, and drops an agent that is not there", () =>
    withFactoryWorld(async (w) => {
      const insert = rowInserter(w.one);
      await factoryRate(w, "EUR", "1.25", "2026-01-01");
      const supplier = await insert("factory_suppliers", { company_id: w.companyId, name: "Goods" });
      const body = {
        supplierId: supplier,
        arrivalDate: DAY,
        currencyCode: "EUR",
        fxRateToUsd: "1.25",
        totalKg: "1000",
        ratePerKg: "0.5",
        commissionCurrencyCode: "EUR",
        commissionAmount: "40",
      };
      const stale = await insert("factory_suppliers", { company_id: w.companyId, name: "Agent" });
      const res = await whileChanging(
        w,
        /select "id" from "factory_suppliers"/,
        ["DELETE FROM factory_suppliers WHERE id = $1", [stale]],
        () => w.agent.post(CONTAINERS).send({ ...body, containerNumber: "ABCU1", commissionSupplierId: stale })
      );
      expect(res.status, res.text).toBeLessThan(300);
      const [row] = await w.q(
        `SELECT commission_supplier_id AS agent, commission_fx_rate_to_usd::float8 AS rate
           FROM factory_containers WHERE id = $1`,
        [res.body.id]
      );
      expect(row).toEqual({ agent: null, rate: 1.25 });
    }));

  it("leaves with the container, and so does its daybook line", () =>
    withFactoryWorld(async (w) => {
      const insert = rowInserter(w.one);
      const company_id = w.companyId;
      const container = async (status: string) => {
        const id = await insert("factory_containers", {
          company_id,
          container_number: `${w.tag}${status}`,
          supplier_id: await insert("factory_suppliers", { company_id, name: status }),
          status,
        });
        const commission = await insert("factory_container_commissions", {
          company_id,
          container_id: id,
          person_name: "Agent",
          commission_rate: "1",
          commission_total: "50",
        });
        await insert("factory_daybook_entries", {
          company_id,
          tx_date: DAY,
          tx_type: "COMMISSION",
          description: "Commission",
          reference_id: commission,
          reference_table: "factory_container_commissions",
        });
        return id;
      };
      const lines = () =>
        w.q("SELECT id FROM factory_daybook_entries WHERE company_id = $1 AND tx_type = 'COMMISSION'", [company_id]);
      await ok(w, "delete", `${CONTAINERS}/${await container("PENDING")}`);
      expect(await lines()).toEqual([]);
      const offloaded = await container("OFFLOADED");
      await insert("factory_raw_stock", {
        company_id,
        container_id: offloaded,
        received_kg: 10,
        used_kg: 0,
        cost_per_kg: 1,
      });
      await ok(w, "post", `${CONTAINERS}/${offloaded}/reverse-offload`, {});
      expect(await lines()).toEqual([]);
    }));
});

describe("a factory record", () => {
  it("in use is not deleted", () =>
    withFactoryWorld(async (w) => {
      const insert = rowInserter(w.one);
      const company_id = w.companyId;
      const presser = await insert("factory_workers", { company_id, full_name: "Presser" });
      await insert("factory_bales", {
        company_id,
        bale_code: "B1",
        reference_number: "R1",
        weight_kg: "50",
        finalized_by: presser,
      });
      const paid = await insert("factory_workers", { company_id, full_name: "Paid" });
      await insert("factory_payrolls", { company_id, worker_id: paid, period_start: DAY, period_end: DAY });
      await expectReplies(w, [
        ["delete", `/api/factory/workers/${presser}`, null, 400, "Cannot delete: this worker has 1 bale entries"],
        ["delete", `/api/factory/workers/${paid}`, null, 400, "Cannot delete: this worker has 1 payroll record(s)"],
      ]);
      expect(await w.q("SELECT id FROM factory_workers WHERE company_id = $1", [company_id])).toHaveLength(2);
    }));

  it("of a new article takes the next free code", () =>
    withFactoryWorld(async (w) => {
      const insert = rowInserter(w.one);
      const taken = { company_id: w.companyId, name: "Shirts" };
      const res = await whileChanging(
        w,
        /select "id" from "factory_bale_products"/,
        [
          "INSERT INTO factory_bale_products (company_id, code, name, article_code) VALUES ($1, 'X', 'Shirts', 'HMD00001')",
          [w.companyId],
        ],
        () =>
          w.agent
            .post("/api/factory/bales/import")
            .send({ erpLocationId: w.locationId, bales: [{ itemName: "Trousers", barcode: "T1", weight: "45" }] })
      );
      expect(res.status, res.text).toBeLessThan(300);
      const codes = await w.q("SELECT name, article_code FROM factory_bale_products WHERE company_id = $1 ORDER BY 2", [
        w.companyId,
      ]);
      expect(codes).toEqual([
        { name: taken.name, article_code: "HMD00001" },
        { name: "Trousers", article_code: "HMD00002" },
      ]);
      await insert("factory_bale_products", { ...taken, code: "Y", article_code: "HMD00009" });
    }));

  it("is deleted from the daybook only by the right role and never from the audit trail", () =>
    withFactoryWorld(async (w) => {
      const entry = (tx_type: string, more: Record<string, unknown> = {}) =>
        rowInserter(w.one)("factory_daybook_entries", {
          company_id: w.companyId,
          tx_date: DAY,
          tx_type,
          description: tx_type,
          ...more,
        });
      const audit = await entry("PRODUCTION_TARGET_NOTE");
      const note = await entry("NOTE");
      const bonus = await entry("PRODUCTION_BONUS", {
        reference_table: "factory_target_bonus_payments",
        reference_id: 1,
      });
      const url = (id: number) => `/api/factory/daybook/entry/${id}`;
      await expectReplies(w, [
        ["delete", url(audit), null, 409, "Production bonus audit entries cannot be hard-deleted"],
      ]);
      await expectReplies({ agent: await w.agentFor("Developer") }, [
        ["delete", url(bonus), null, 403, "Only Admin or Owner can reverse bonuses"],
      ]);
      await expectReplies({ agent: await w.agentFor("Owner") }, [
        ["delete", url(note), null, 403, "Only Admin or Developer can permanently delete non-financial entries"],
      ]);
      expect(await w.q("SELECT id FROM factory_daybook_entries WHERE company_id = $1", [w.companyId])).toHaveLength(3);
    }));
});
