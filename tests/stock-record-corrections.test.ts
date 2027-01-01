/**
 * The owner-approved stock corrections against PostgreSQL in rolled-back
 * transactions: what they change, that they run once, and that they refuse
 * records that changed since the review.
 */
import { randomUUID } from "node:crypto";
import { describe, expect, it } from "vitest";
import { db } from "../server/db";
import { applySilentProduction } from "../server/services/inventory/silentProductionService";
import { matchSaleCostToStockTx } from "../server/services/inventory/stock-corrections/bookSaleCost";
import { removeSilentProductionTx } from "../server/services/inventory/stock-corrections/removeSilentProduction";
import { setMissingStockCostTx } from "../server/services/inventory/stock-corrections/setMissingStockCost";
import { erpWorld } from "./helpers/itemMarketFixture";
import type { FactoryWorld } from "./helpers/rolledBackFactoryApp";
import { item } from "./helpers/voucherReadFixture";

const actor = { userId: "system", username: "stock-correction:test", reason: "test" };
const REPORT = "/api/reports/stock-summary-profitability";

async function stock(w: FactoryWorld, itemId: number, quantity: number, value: number) {
  await w.q(
    `INSERT INTO inventory (company_id, location_id, stock_item_id, quantity, average_rate, total_value)
     VALUES ($1, $2, $3, $4::numeric, CASE WHEN $4::numeric = 0 THEN 0 ELSE $5::numeric / $4::numeric END, $5::numeric)`,
    [w.companyId, w.locationId, itemId, quantity, value]
  );
}

const held = async (w: FactoryWorld, itemId: number) =>
  (
    await w.q<{ quantity: string; total_value: string }>(
      `SELECT quantity, total_value FROM inventory WHERE stock_item_id = $1`,
      [itemId]
    )
  ).map((row) => [Number(row.quantity), Number(row.total_value)])[0];

async function sale(w: FactoryWorld, itemId: number, amounts: { sales: number; cost: number; moved: number }) {
  const voucherId = await w.one(
    `INSERT INTO vouchers (company_id, voucher_number, voucher_type, voucher_date, location_id, total_amount, created_at)
     VALUES ($1, $2, 'Sales', CURRENT_DATE, $3, $4, now() + interval '1 minute') RETURNING id`,
    [w.companyId, `S-${randomUUID().slice(0, 8)}`, w.locationId, amounts.sales]
  );
  const lineId = await w.one(
    `INSERT INTO sales_items (voucher_id, stock_item_id, quantity, selling_price, total_sales, cost_price, total_cost, profit, value_moved)
     VALUES ($1, $2, 1, $3, $3, $4::numeric, $4::numeric, $3::numeric - $4::numeric, $5) RETURNING id`,
    [voucherId, itemId, amounts.sales, amounts.cost, amounts.moved]
  );
  return { voucherId, lineId };
}

const saleLine = async (w: FactoryWorld, lineId: number) => {
  const [row] = await w.q<Record<string, string>>(
    `SELECT total_cost, value_moved, cost_price, profit FROM sales_items WHERE id = $1`,
    [lineId]
  );
  return [row.total_cost, row.value_moved, row.cost_price, row.profit].map(Number);
};

/** Two bales entered without a cost: the first item holds other stock, the second has only its free bale. */
async function silentEntry(w: FactoryWorld) {
  const [coat, pant] = [await item(w, "Coat"), await item(w, "Pant")];
  await stock(w, coat, 4, 100);
  await stock(w, pant, 1, 80);
  await applySilentProduction({
    companyId: w.companyId,
    locationId: w.locationId,
    type: "Production",
    items: [coat, pant].map((stockItemId) => ({ stockItemId, quantity: 1 })),
    actor: null,
  });
  const [{ source_id: operationId }] = await w.q<{ source_id: string }>(
    `SELECT DISTINCT source_id FROM inventory_value_movements WHERE company_id = $1`,
    [w.companyId]
  );
  return { coat, pant, entry: { companyId: w.companyId, operationId, lines: 2, quantity: "2" } };
}

describe("taking back a silent production entry without a cost", () => {
  it("removes the bales, keeps the stock value and gives the last sale its full cost, once", async () => {
    await erpWorld(async (w) => {
      const { coat, pant, entry } = await silentEntry(w);
      expect(await held(w, pant)).toEqual([2, 80]);
      // One of the two pants is sold at half the real cost.
      await w.q(`UPDATE inventory SET quantity = 1, total_value = 40 WHERE stock_item_id = $1`, [pant]);
      const { lineId } = await sale(w, pant, { sales: 150, cost: 40, moved: 40 });

      const result = await db.transaction((tx) => removeSilentProductionTx(tx, entry, actor));
      expect(result).toEqual({ lines: 2, quantity: "2", movedToSales: "40.00" });
      expect(await held(w, coat)).toEqual([4, 100]);
      expect(await held(w, pant)).toEqual([0, 0]);
      expect(await saleLine(w, lineId)).toEqual([80, 80, 80, 70]);

      const [moved] = await w.q(
        `SELECT sum(quantity_delta)::float8 AS quantity, count(*)::int AS lines,
                count(reversal_of_movement_id)::int AS reversals
           FROM canonical_stock_movements WHERE company_id = $1`,
        [w.companyId]
      );
      expect(moved).toEqual({ quantity: 0, lines: 4, reversals: 2 });

      expect(await db.transaction((tx) => removeSilentProductionTx(tx, entry, actor))).toBeNull();
      expect(await held(w, coat)).toEqual([4, 100]);
    });
  });

  it("leaves nothing without a cost in the stock report", async () => {
    await erpWorld(async (w) => {
      const { entry } = await silentEntry(w);
      const [{ today }] = await w.q<{ today: string }>(
        `SELECT movement_date::text AS today FROM inventory_value_movements WHERE company_id = $1 LIMIT 1`,
        [w.companyId]
      );
      const coverage = async () => {
        const res = await w.agent.get(REPORT).query({ startDate: today, endDate: today });
        return res.body.companies[0].checks.find((check: { key: string }) => check.key === "cost-coverage");
      };
      expect((await coverage()).count).toBe(2);
      await db.transaction((tx) => removeSilentProductionTx(tx, entry, actor));
      expect((await coverage()).count).toBe(0);
    });
  });

  it("refuses when the entry is not the reviewed one or its bales are gone", async () => {
    await erpWorld(async (w) => {
      const { coat, pant, entry } = await silentEntry(w);
      await expect(db.transaction((tx) => removeSilentProductionTx(tx, { ...entry, lines: 3 }, actor))).rejects.toThrow(
        "SILENT_ENTRY_CHANGED_SINCE_REVIEW"
      );
      await w.q(`UPDATE inventory SET quantity = 0, total_value = 0 WHERE stock_item_id = $1`, [pant]);
      await expect(db.transaction((tx) => removeSilentProductionTx(tx, entry, actor))).rejects.toThrow(
        "SILENT_ENTRY_STOCK_ALREADY_USED"
      );
      expect(await held(w, coat)).toEqual([5, 100]);
    });
  });
});

describe("correcting a saved cost", () => {
  it("gives a sale the cost of the stock it took out", async () => {
    await erpWorld(async (w) => {
      const { voucherId, lineId } = await sale(w, await item(w, "Coat"), { sales: 170, cost: 146.1, moved: 93.95 });
      const match = (companyId: number) =>
        db.transaction((tx) => matchSaleCostToStockTx(tx, companyId, voucherId, actor));
      expect(await match(w.companyId + 1)).toBe(0);
      expect(await match(w.companyId)).toBe(1);
      expect(await saleLine(w, lineId)).toEqual([93.95, 93.95, 93.95, 76.05]);
      expect(await match(w.companyId)).toBe(0);
    });
  });

  it("values only stock that is held without a cost", async () => {
    await erpWorld(async (w) => {
      const [free, costed, empty] = [await item(w, "Free"), await item(w, "Costed"), await item(w, "Empty")];
      await stock(w, free, 1, 0);
      await stock(w, costed, 2, 50);
      await stock(w, empty, 0, 0);
      const missing = {
        ...{ companyId: w.companyId, locationId: w.locationId, rate: "0.10", date: "2026-12-31" },
        stockItemIds: [free, costed, empty],
      };
      expect(await db.transaction((tx) => setMissingStockCostTx(tx, missing, actor))).toBe(1);
      const [rate] = await w.q(`SELECT average_rate::float8 AS rate FROM inventory WHERE stock_item_id = $1`, [free]);
      expect(rate).toEqual({ rate: 0.1 });
      expect([await held(w, free), await held(w, costed), await held(w, empty)]).toEqual([
        [1, 0.1],
        [2, 50],
        [0, 0],
      ]);
      expect(await db.transaction((tx) => setMissingStockCostTx(tx, missing, actor))).toBe(0);
    });
  });
});
