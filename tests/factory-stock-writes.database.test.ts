/**
 * The named writes of factory_bales and factory_raw_stock
 * (server/services/factory/factory-stock-writes) against PostgreSQL, in one
 * rolled-back transaction per test.
 *
 * Pinned: a write asked for under another company changes nothing; corrections
 * leave status and cost alone; removal, restoration, waste dispatch and purge
 * end in the state they name; the replay writes refuse a row that moved on, and
 * report how many rows changed.
 */
import { describe, expect, it } from "vitest";

import { withFactoryWorld, type FactoryWorld } from "./helpers/rolledBackFactoryApp";
import { db, type DbTransaction } from "../server/db";
import * as bales from "../server/services/factory/factory-stock-writes/factoryBaleWrites";
import * as details from "../server/services/factory/factory-stock-writes/factoryBaleDetailWrites";
import * as raw from "../server/services/factory/factory-stock-writes/factoryRawStockWrites";
import * as repair from "../server/services/factory/factory-stock-writes/factoryStockRepairWrites";

let seq = 0;
const inTx = <T>(work: (tx: DbTransaction) => Promise<T>) => db.transaction(work);

const addProduct = (w: FactoryWorld, name = "Mix") =>
  w.one(`INSERT INTO factory_bale_products (company_id, code, name) VALUES ($1, $2, $3) RETURNING id`, [
    w.companyId,
    `${w.tag}-P${++seq}`,
    name,
  ]);

const addMix = (w: FactoryWorld) =>
  w.one(`INSERT INTO factory_mix_batches (company_id, batch_code) VALUES ($1, $2) RETURNING id`, [
    w.companyId,
    `${w.tag}-M${++seq}`,
  ]);

function newBale(w: FactoryWorld, productId: number, values: Partial<bales.NewFactoryBale> = {}) {
  return {
    companyId: w.companyId,
    productId,
    baleCode: "MIX",
    productName: "Mix",
    referenceNumber: `${w.tag}-B${++seq}`,
    erpLocationId: w.locationId,
    weightKg: "10",
    costPerKg: "2",
    totalCost: "20",
    status: "IN_STOCK",
    ...values,
  };
}

async function readBale(w: FactoryWorld, id: number) {
  const [row] = await w.q(`SELECT * FROM factory_bales WHERE id = $1`, [id]);
  return row;
}

async function addRawStock(w: FactoryWorld, usedKg = "40") {
  const containerId = await w.one(
    `INSERT INTO factory_containers (company_id, container_number) VALUES ($1, $2) RETURNING id`,
    [w.companyId, `${w.tag}-C${++seq}`]
  );
  const row = await inTx((tx) =>
    raw.addFactoryRawStockTx(tx, { companyId: w.companyId, containerId, receivedKg: "100", usedKg, costPerKg: "1" })
  );
  return { containerId, rawStockId: row.id };
}

async function readRaw(w: FactoryWorld, id: number) {
  const [row] = await w.q(`SELECT * FROM factory_raw_stock WHERE id = $1`, [id]);
  return row;
}

describe("factory bale writes", () => {
  it("adds bales, corrects what they are and leaves status and cost alone", () =>
    withFactoryWorld(async (w) => {
      const p = await addProduct(w);
      const [a, b] = await inTx((tx) => bales.addFactoryBalesTx(tx, [newBale(w, p), newBale(w, p)]));
      const changed = await inTx((tx) =>
        details.correctFactoryBalesTx(tx, { companyId: w.companyId, baleIds: [a.id, b.id] }, { productName: "Shirts" })
      );
      expect(changed.map((row) => row.productName)).toEqual(["Shirts", "Shirts"]);
      expect(await readBale(w, a.id)).toMatchObject({
        product_name: "Shirts",
        status: "IN_STOCK",
        total_cost: a.totalCost,
      });

      const elsewhere = { companyId: w.companyId + 1, baleId: a.id };
      expect(await inTx((tx) => details.correctFactoryBaleTx(tx, elsewhere, { productName: "No" }))).toBeUndefined();
      expect(await inTx((tx) => bales.setFactoryBaleCostTx(tx, elsewhere, { totalCost: "1" }))).toBeUndefined();
      expect(await inTx((tx) => bales.removeFactoryBaleTx(tx, elsewhere))).toBeUndefined();
      expect(await inTx((tx) => bales.restoreFactoryBaleTx(tx, elsewhere))).toBeNull();
      await inTx((tx) => bales.setFactoryBaleWasteDispatchTx(tx, elsewhere, null));
      await inTx((tx) => bales.purgeFactoryBaleTx(tx, elsewhere));
      expect(await readBale(w, a.id)).toMatchObject({
        product_name: "Shirts",
        status: "IN_STOCK",
        total_cost: a.totalCost,
      });

      await inTx((tx) =>
        details.relabelFactoryBaleTx(tx, { companyId: w.companyId, from: b.referenceNumber, to: `${w.tag}-NEW` })
      );
      expect((await readBale(w, b.id)).reference_number).toBe(`${w.tag}-NEW`);
    }));

  it("carries a product change to its bales, invoiced ones only when asked", () =>
    withFactoryWorld(async (w) => {
      const p = await addProduct(w);
      const other = await addProduct(w, "Other");
      const [open, sold, elsewhere] = await inTx((tx) =>
        bales.addFactoryBalesTx(tx, [newBale(w, p), newBale(w, p), newBale(w, other)])
      );
      const product = { companyId: w.companyId, productId: p };
      expect(await inTx((tx) => details.correctProductFactoryBales(tx, product, { productName: "Coats" }))).toBe(2);
      expect(
        await inTx((tx) =>
          details.correctProductFactoryBales(tx, product, { productName: "Jeans" }, { includeInvoiced: true })
        )
      ).toBe(2);
      expect((await readBale(w, elsewhere.id)).product_name).toBe("Mix");

      const moved = await inTx((tx) =>
        details.mergeFactoryBaleProductsTx(tx, {
          companyId: w.companyId,
          fromProductIds: [p],
          to: { id: other, articleCode: null, name: "Other" },
        })
      );
      expect(moved).toBe(2);
      for (const id of [open.id, sold.id])
        expect(await readBale(w, id)).toMatchObject({ product_id: other, article_code: null, product_name: "Other" });
    }));

  it("removes a bale once, restores it, rebuilds and purges it", () =>
    withFactoryWorld(async (w) => {
      const p = await addProduct(w);
      const bale = await inTx((tx) => bales.addFactoryBaleTx(tx, newBale(w, p)));
      const key = { companyId: w.companyId, baleId: bale.id };
      expect(await inTx((tx) => bales.restoreFactoryBaleTx(tx, key, { onlyIfDeleted: true }))).toBeNull();
      expect((await inTx((tx) => bales.removeFactoryBaleTx(tx, key)))?.status).toBe("DELETED");
      expect(await inTx((tx) => bales.removeFactoryBaleTx(tx, key))).toBeUndefined();
      expect(await inTx((tx) => bales.restoreFactoryBaleTx(tx, key, { onlyIfDeleted: true }))).toEqual({
        id: bale.id,
        status: "IN_STOCK",
      });
      expect((await readBale(w, bale.id)).deleted_at).toBeNull();

      const [{ snapshot }] = await w.q<{ snapshot: object }>(
        `SELECT to_jsonb(b) AS snapshot FROM factory_bales b WHERE id = $1`,
        [bale.id]
      );
      expect(await inTx((tx) => bales.reinsertPurgedFactoryBaleTx(tx, snapshot))).toBeNull();
      await inTx((tx) => bales.purgeFactoryBaleTx(tx, key));
      expect(await readBale(w, bale.id)).toBeUndefined();
      expect(await inTx((tx) => bales.reinsertPurgedFactoryBaleTx(tx, snapshot))).toEqual({
        id: bale.id,
        status: "IN_STOCK",
      });

      await inTx((tx) => bales.purgeFactoryBaleTx(tx, key));
      const { status: _status, ...record } = newBale(w, p);
      const rebuild = { ...record, id: bale.id, deletedAt: new Date() };
      expect(await inTx((tx) => bales.rebuildDeletedFactoryBaleTx(tx, rebuild))).toEqual({
        id: bale.id,
        status: "DELETED",
      });
      expect(await inTx((tx) => bales.rebuildDeletedFactoryBaleTx(tx, rebuild))).toBeNull();
    }));

  it("sends a bale to waste and back, and moves only stocked bales at the source", () =>
    withFactoryWorld(async (w) => {
      const p = await addProduct(w);
      const [a, b] = await inTx((tx) =>
        bales.addFactoryBalesTx(tx, [newBale(w, p), newBale(w, p, { status: "RESERVED" })])
      );
      const dispatch = await w.one(
        `INSERT INTO factory_bale_waste_dispatches (company_id, dispatch_number, dispatch_date)
         VALUES ($1, $2, CURRENT_DATE) RETURNING id`,
        [w.companyId, `${w.tag}-W`]
      );
      const key = { companyId: w.companyId, baleId: a.id };
      await inTx((tx) => bales.setFactoryBaleWasteDispatchTx(tx, key, dispatch));
      expect(await readBale(w, a.id)).toMatchObject({ status: "DISPATCHED", waste_dispatch_id: dispatch });
      await inTx((tx) => bales.setFactoryBaleWasteDispatchTx(tx, key, null));
      expect(await readBale(w, a.id)).toMatchObject({ status: "IN_STOCK", waste_dispatch_id: null });

      const to = await w.one(`INSERT INTO locations (company_id, name, code) VALUES ($1, $2, $3) RETURNING id`, [
        w.companyId,
        `${w.tag}-L`,
        `${w.tag}-L`,
      ]);
      const move = {
        companyId: w.companyId,
        baleIds: [a.id, b.id],
        fromLocationId: w.locationId,
        toLocationId: to,
        movedAt: new Date(),
      };
      expect(await inTx((tx) => bales.moveFactoryBalesTx(tx, move))).toEqual([a.id]);
      expect(await inTx((tx) => bales.moveFactoryBalesTx(tx, move))).toEqual([]);
    }));

  it("stocks a pressed bale, links and unlinks its mix, and frees orphaned reservations", () =>
    withFactoryWorld(async (w) => {
      const p = await addProduct(w);
      const mix = await addMix(w);
      const bale = await inTx((tx) => bales.addFactoryBaleTx(tx, newBale(w, p, { status: "PENDING_PRESSING" })));
      const key = { companyId: w.companyId, baleId: bale.id };
      const stocked = await inTx((tx) =>
        bales.stockPressedFactoryBaleTx(tx, key, {
          erpLocationId: w.locationId,
          mixBatchId: mix,
          costPerKg: "3",
          totalCost: "30",
          finalizedAt: new Date(),
        })
      );
      expect(stocked).toMatchObject({ status: "IN_STOCK", mixBatchId: mix });
      await inTx((tx) => bales.unlinkFactoryBalesFromMixTx(tx, { companyId: w.companyId, mixBatchId: mix }));
      expect((await readBale(w, bale.id)).mix_batch_id).toBeNull();
      await inTx((tx) => bales.linkFactoryBalesToMixTx(tx, { ...key, baleIds: [bale.id], mixBatchId: mix }));
      expect((await readBale(w, bale.id)).mix_batch_id).toBe(mix);

      await w.q(`UPDATE factory_bales SET status = 'RESERVED_FOR_ORDER' WHERE id = $1`, [bale.id]);
      expect(await bales.releaseOrphanedFactoryBales(db, w.companyId)).toBe(1);
      expect((await readBale(w, bale.id)).status).toBe("IN_STOCK");
    }));
});

describe("factory raw-stock writes", () => {
  it("records receipts, consumption, cost and removal of the company's row only", () =>
    withFactoryWorld(async (w) => {
      const { containerId, rawStockId } = await addRawStock(w);
      const key = { companyId: w.companyId, rawStockId };
      const elsewhere = { companyId: w.companyId + 1, rawStockId };
      await raw.setFactoryRawStockReceivedKg(db, elsewhere, "1");
      await raw.setFactoryRawStockUsedKg(db, { ...elsewhere, rawStockIds: [rawStockId] }, "1");
      await inTx((tx) => raw.editOpeningRawStockTx(tx, elsewhere, { receivedKg: "1" }));
      await inTx((tx) => raw.purgeFactoryRawStockTx(tx, elsewhere));
      expect(await inTx((tx) => raw.restoreFactoryRawStockTx(tx, elsewhere))).toBeUndefined();
      let row = await readRaw(w, rawStockId);
      expect([Number(row.received_kg), Number(row.used_kg)]).toEqual([100, 40]);

      const container = { companyId: w.companyId, containerId };
      await inTx((tx) => raw.giveBackContainerRawStockTx(tx, container, "15.5"));
      expect(Number((await readRaw(w, rawStockId)).used_kg)).toBe(24.5);
      await inTx((tx) => raw.giveBackContainerRawStockTx(tx, container, "99"));
      expect(Number((await readRaw(w, rawStockId)).used_kg)).toBe(0);

      await raw.setFactoryRawStockReceivedKg(db, key, "120");
      await raw.setFactoryRawStockUsedKg(db, { ...key, rawStockIds: [rawStockId] }, "7");
      await inTx((tx) => raw.setFactoryRawStockCostTx(tx, key, { costPerKg: "4", costPerKgUsd: "5" }));
      await inTx((tx) => raw.editOpeningRawStockTx(tx, key, {}));
      row = await readRaw(w, rawStockId);
      expect([row.received_kg, row.used_kg, row.cost_per_kg, row.cost_per_kg_usd].map(Number)).toEqual([120, 7, 4, 5]);

      await inTx((tx) => raw.removeFactoryRawStockTx(tx, key));
      expect((await readRaw(w, rawStockId)).deleted_at).not.toBeNull();
      expect((await inTx((tx) => raw.restoreFactoryRawStockTx(tx, key)))?.deletedAt).toBeNull();

      const purged = await inTx((tx) => raw.purgeContainerRawStockTx(tx, container));
      expect(purged).toMatchObject([{ id: rawStockId, container_id: containerId }]);
      expect(await readRaw(w, rawStockId)).toBeUndefined();
    }));
});

describe("factory stock repair writes", () => {
  it("change only the row as it was approved, and count it", () =>
    withFactoryWorld(async (w) => {
      const p = await addProduct(w);
      const mix = await addMix(w);
      const bale = await inTx((tx) => bales.addFactoryBaleTx(tx, newBale(w, p)));
      const cost = { baleId: bale.id, costPerKg: "3", totalCost: "30" };
      expect(await repair.replayFactoryBaleCost(w.client, w.companyId + 1, cost)).toBe(0);
      expect(await repair.replayFactoryBaleCost(w.client, w.companyId, { ...cost, mixBatchId: mix })).toBe(0);
      expect(await repair.replayFactoryBaleCost(w.client, w.companyId, { ...cost, mixBatchId: null })).toBe(1);
      expect(await repair.assignFactoryBaleToMix(w.client, w.companyId, { ...cost, mixBatchId: mix })).toBe(1);
      expect(await repair.assignFactoryBaleToMix(w.client, w.companyId, { ...cost, mixBatchId: mix })).toBe(0);
      expect(await repair.replayFactoryBaleCost(w.client, w.companyId, { ...cost, mixBatchId: mix })).toBe(1);

      await w.q(`UPDATE factory_bales SET deleted_at = NOW() WHERE id = $1`, [bale.id]);
      expect(await repair.replayFactoryBaleCost(w.client, w.companyId, { ...cost, activeOnly: true })).toBe(0);
      expect(await repair.replayFactoryBaleCost(w.client, w.companyId, cost)).toBe(1);
      expect(await repair.markDeletedFactoryBales(w.client)).toContain(bale.referenceNumber);
      expect((await readBale(w, bale.id)).status).toBe("DELETED");

      const { containerId, rawStockId } = await addRawStock(w);
      const row = { rawStockId, containerId };
      expect(
        await repair.consumeFactoryRawStock(w.client, w.companyId, { ...row, containerId: containerId + 1, kg: "5" })
      ).toBe(0);
      expect(await repair.consumeFactoryRawStock(w.client, w.companyId, { ...row, kg: "5" })).toBe(1);
      expect(await repair.replayFactoryRawStockUsdCost(w.client, w.companyId, { ...row, costPerKgUsd: "9" })).toBe(1);
      expect(
        await repair.restoreFactoryRawStockCosts(w.client, w.companyId, {
          rawStockId,
          costPerKg: "2",
          costPerKgUsd: null,
        })
      ).toBe(1);
      const stored = await readRaw(w, rawStockId);
      expect([Number(stored.used_kg), Number(stored.cost_per_kg), stored.cost_per_kg_usd]).toEqual([45, 2, null]);
    }));

  it("adds one pending bale per reference", () =>
    withFactoryWorld(async (w) => {
      const p = await addProduct(w);
      const pressingBatchId = await w.one(
        `INSERT INTO factory_pressing_batches (company_id, product_id, expected_count)
         VALUES ($1, $2, 2) RETURNING id`,
        [w.companyId, p]
      );
      const referenceNumbers = [`${w.tag}-X1`, `${w.tag}-X2`];
      const added = await repair.addPendingPressingBales(w.client, w.companyId, {
        batchId: pressingBatchId,
        product: { id: p, code: "MIX", article_code: null, name: "Mix" },
        weightKg: "10",
        referenceNumbers,
      });
      expect(added).toBe(2);
      const rows = await w.q(
        `SELECT reference_number, status FROM factory_bales WHERE pressing_batch_id = $1 ORDER BY id`,
        [pressingBatchId]
      );
      expect(rows).toEqual(referenceNumbers.map((ref) => ({ reference_number: ref, status: "PENDING_PRESSING" })));
    }));
});
