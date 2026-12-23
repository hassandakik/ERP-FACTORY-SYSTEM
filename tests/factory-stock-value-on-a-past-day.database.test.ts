/** The value of the factory's stock on a past day, at the prices and rates recorded for that day. */
import { describe, expect, it } from "vitest";
import { computeHistoricalFactoryInventory } from "../server/services/factory/netpositionhistoricalinventory/netPositionHistoricalInventory";
import { FACTORY_ROW_HISTORY_VERSION } from "../server/services/audit/factoryRowHistory";
import { rowInserter } from "./helpers/insertRow";
import { withFactoryWorld, type FactoryWorld } from "./helpers/rolledBackFactoryApp";

const daysAgo = (days: number) => new Date(Date.now() - days * 86_400_000).toISOString();
const day = (days: number) => daysAgo(days).slice(0, 10);

/** Changes the evidence itself, which only a restored backup or this test may do. */
async function unguarded(w: FactoryWorld, work: () => Promise<unknown>) {
  await w.q("SET CONSTRAINTS ALL IMMEDIATE");
  await w.q("SET LOCAL session_replication_role = replica");
  await work();
  await w.q("SET LOCAL session_replication_role = origin");
}

async function stocked(w: FactoryWorld) {
  const insert = rowInserter(w.one);
  const own = { company_id: w.companyId };
  const supplier = await insert("factory_suppliers", {
    ...own,
    name: `${w.tag} Mill`,
    current_raw_material_cost_per_kg_usd: 2,
  });
  const product = await insert("factory_bale_products", {
    ...own,
    code: "P",
    article_code: "P",
    name: "Shirts",
    production_price: 10,
    selling_price: 16,
  });
  const container = await insert("factory_containers", {
    ...own,
    container_number: `${w.tag}C`,
    supplier_id: supplier,
    status: "OFFLOADED",
    created_at: daysAgo(12),
  });
  await insert("factory_raw_stock", {
    ...own,
    container_id: container,
    received_kg: 100,
    cost_per_kg: 2,
    cost_per_kg_usd: 2,
    offloaded_at: daysAgo(12),
    created_at: daysAgo(12),
  });
  for (const n of [1, 2, 3])
    await insert("factory_bales", {
      ...own,
      reference_number: `${w.tag}${n}`,
      product_id: product,
      status: "IN_STOCK",
      finalized_at: daysAgo(11),
      created_at: daysAgo(11),
      updated_at: daysAgo(11),
      stock_entry_date: day(11),
    });
  const adjust = (type: string, kg: number, ago: number, cost: number | null = null) =>
    insert("factory_raw_material_adjustments", {
      ...own,
      supplier_id: supplier,
      type,
      kg,
      cost_per_kg: cost,
      date: day(ago),
      created_at: daysAgo(ago),
    });
  /** History began ten days ago with the rows as they are now. */
  const historyBegan = (ago: number) =>
    unguarded(w, async () => {
      await w.q("DELETE FROM factory_row_history_baselines");
      for (const table of ["factory_suppliers", "factory_bale_products"])
        await w.q(
          "INSERT INTO factory_row_history_baselines(table_name,version,baseline_at,snapshot_rows) VALUES($1,$2,$3,1)",
          [table, FACTORY_ROW_HISTORY_VERSION, daysAgo(ago)]
        );
      await w.q("UPDATE factory_row_history SET recorded_at=$2 WHERE company_id=$1", [w.companyId, daysAgo(ago)]);
    });
  const raisePrices = async () => {
    await w.q("UPDATE factory_suppliers SET current_raw_material_cost_per_kg_usd=5 WHERE id=$1", [supplier]);
    await w.q("UPDATE factory_bale_products SET production_price=30,selling_price=40 WHERE id=$1", [product]);
  };
  return { adjust, historyBegan, raisePrices };
}

const on = (w: FactoryWorld, ago: number, mode: "cost" | "selling") =>
  computeHistoricalFactoryInventory(
    w.companyId,
    { asOf: day(ago), businessToday: day(0), timeZone: "UTC", isHistorical: true, historyBasis: "known-at-cutoff" },
    mode
  );

describe("the factory's stock on a past day", () => {
  it("uses the prices and supplier rate of that day after both were raised", () =>
    withFactoryWorld(async (w) => {
      const { adjust, historyBegan, raisePrices } = await stocked(w);
      await adjust("ADD", 10, 8, 2);
      await historyBegan(10);
      await raisePrices();
      const cost = await on(w, 1, "cost");
      expect(cost).toMatchObject({ inventoryValue: 30, rawMaterialValue: 220 });
      expect((await on(w, 1, "selling")).inventoryValue).toBe(48);
      expect((await on(w, 9, "cost")).rawMaterialValue).toBe(200);
      const notes = cost.warnings.join();
      expect(notes).not.toContain("HISTORICAL_STOCK_COST_EDITS_NOT_VERSIONED");
      expect(notes).not.toContain("HISTORICAL_RAW_LOCKED_RATE_UNVERSIONED");
    }));

  it("says so when the prices of that day were never recorded", () =>
    withFactoryWorld(async (w) => {
      const { adjust, historyBegan, raisePrices } = await stocked(w);
      await adjust("DEDUCT", 10, 8);
      await historyBegan(3);
      await raisePrices();
      const cost = await on(w, 5, "cost");
      expect(cost.inventoryValue).toBe(90);
      expect(cost.warnings).toEqual(
        expect.arrayContaining([
          "HISTORICAL_STOCK_COST_EDITS_NOT_VERSIONED",
          "HISTORICAL_RAW_LOCKED_RATE_UNVERSIONED",
          "HISTORICAL_RAW_LEGACY_RECEIPT_FALLBACK",
          "HISTORICAL_RAW_LEGACY_DEDUCT_MUTATED_RECEIPT",
        ])
      );
      expect((await on(w, 5, "selling")).warnings).toContain("HISTORICAL_STOCK_SELLING_PRICE_UNVERSIONED");
    }));

  it("stops when the recorded history of a stocked product or supplier is missing", () =>
    withFactoryWorld(async (w) => {
      const { historyBegan } = await stocked(w);
      await historyBegan(10);
      const forget = (table: string) =>
        unguarded(w, () =>
          w.q("DELETE FROM factory_row_history WHERE company_id=$1 AND table_name=$2", [w.companyId, table])
        );
      await forget("factory_bale_products");
      await expect(on(w, 1, "cost")).rejects.toThrow("HISTORICAL_STOCK_PRODUCT_HISTORY_MISSING");
      await forget("factory_suppliers");
      await expect(on(w, 1, "cost")).rejects.toThrow(/HISTORICAL_(RAW_SUPPLIER_STATE|STOCK_PRODUCT_HISTORY)_MISSING/);
    }));
});
