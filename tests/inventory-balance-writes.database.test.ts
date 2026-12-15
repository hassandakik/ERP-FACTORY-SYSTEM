/**
 * The ERP stock writers routed through the inventory service (audit item 3.6).
 *
 * Each scenario seeds rows, runs the converted writer and compares the
 * resulting `inventory` rows with what the old direct write produced (the
 * expected values below are the old code's formulas worked by hand), plus the
 * evidence the service leaves: canonical movements for the archive's issues
 * and receipts, valuation overrides for direct overwrites. Everything runs in
 * one rolled-back transaction.
 */
import { describe, expect, it } from "vitest";

import { withFactoryWorld, type FactoryWorld } from "./helpers/rolledBackFactoryApp";
import {
  archiveStockGroupAtLocation,
  restoreStockGroupLocationArchive,
} from "../server/storage/inventory/stockMovementStorage";
import { updateInventoryTx } from "../server/storage/inventory/locationInventoryStorage";
import { updateCostPricesByBarcode } from "../server/storage/stock-ops/cost-prices";
import {
  mergeInventoryItemRowsTx,
  restoreInventoryRowsTx,
} from "../server/services/inventory/inventory-balance-writes/inventoryBalanceWrites";
import { db } from "../server/db";

let seq = 0;

const item = (w: FactoryWorld) =>
  w.one(
    `INSERT INTO stock_items (company_id, code, name, uom) VALUES ($1, $2::varchar, $2::text, 'PCS') RETURNING id`,
    [w.companyId, `${w.tag}-I${++seq}`]
  );

const location = (w: FactoryWorld) =>
  w.one(`INSERT INTO locations (company_id, code, name) VALUES ($1, $2, 'Second') RETURNING id`, [
    w.companyId,
    `${w.tag}-L${++seq}`.slice(0, 20),
  ]);

const stock = (w: FactoryWorld, locationId: number, stockItemId: number, q: string, rate: string, value: string) =>
  w.q(
    `INSERT INTO inventory (company_id, location_id, stock_item_id, quantity, average_rate, total_value)
     VALUES ($1, $2, $3, $4, $5, $6)
     ON CONFLICT (location_id, stock_item_id)
     DO UPDATE SET quantity = EXCLUDED.quantity, average_rate = EXCLUDED.average_rate, total_value = EXCLUDED.total_value`,
    [w.companyId, locationId, stockItemId, q, rate, value]
  );

async function row(w: FactoryWorld, locationId: number, stockItemId: number) {
  const [found] = await w.q(
    `SELECT quantity::numeric::text AS q, average_rate::numeric::text AS rate, total_value::numeric::text AS value
       FROM inventory WHERE location_id = $1 AND stock_item_id = $2`,
    [locationId, stockItemId]
  );
  return found ? { q: Number(found.q), rate: Number(found.rate), value: Number(found.value) } : null;
}

const overrides = (w: FactoryWorld, stockItemId: number) =>
  w.q(
    `SELECT source_type, before_quantity::numeric::float8 AS bq, before_total_value::numeric::float8 AS bv,
            after_quantity::numeric::float8 AS aq, after_average_rate::numeric::float8 AS ar,
            after_total_value::numeric::float8 AS av
       FROM inventory_valuation_overrides WHERE stock_item_id = $1 ORDER BY id`,
    [stockItemId]
  );

describe("stock-group archive and restore move stock through adjustInventory", () => {
  it("empties the rows, then receives them back at their archived value", () =>
    withFactoryWorld(async (w) => {
      const a = await item(w);
      const b = await item(w);
      await stock(w, w.locationId, a, "4", "2.5", "10");
      await stock(w, w.locationId, b, "3", "1.3333333", "4");

      const archive = await archiveStockGroupAtLocation(w.companyId, w.locationId, null, w.username, "test");
      expect(Number(archive.totalValue)).toBe(14);
      // Old path: quantity and value set to 0, the rate kept.
      expect(await row(w, w.locationId, a)).toEqual({ q: 0, rate: 2.5, value: 0 });
      expect(await row(w, w.locationId, b)).toEqual({ q: 0, rate: 1.3333333, value: 0 });

      // Item A received more stock while the group was archived.
      await stock(w, w.locationId, a, "2", "3", "6");
      await restoreStockGroupLocationArchive(archive.id, w.companyId);
      // Old path: existing value plus the archived value, average = value / quantity.
      expect(await row(w, w.locationId, a)).toEqual({ q: 6, rate: 2.6666667, value: 16 });
      expect(await row(w, w.locationId, b)).toEqual({ q: 3, rate: 1.3333333, value: 4 });

      const movements = await w.q(
        `SELECT source_type, stock_item_id, quantity_delta::numeric::float8 AS qd
           FROM canonical_stock_movements WHERE company_id = $1 ORDER BY id`,
        [w.companyId]
      );
      expect(movements).toEqual([
        { source_type: "stock_group_location_archive", stock_item_id: a, qd: -4 },
        { source_type: "stock_group_location_archive", stock_item_id: b, qd: -3 },
        { source_type: "stock_group_location_archive_restore", stock_item_id: a, qd: 4 },
        { source_type: "stock_group_location_archive_restore", stock_item_id: b, qd: 3 },
      ]);
    }));

  it("restores into a location that has no row any more", () =>
    withFactoryWorld(async (w) => {
      const a = await item(w);
      await stock(w, w.locationId, a, "5", "1.2", "6");
      const archive = await archiveStockGroupAtLocation(w.companyId, w.locationId, null, w.username);
      await w.q(`DELETE FROM inventory WHERE stock_item_id = $1`, [a]);
      await restoreStockGroupLocationArchive(archive.id, w.companyId);
      // Old path inserted the archived row as it was.
      expect(await row(w, w.locationId, a)).toEqual({ q: 5, rate: 1.2, value: 6 });
    }));
});

describe("direct overwrites go through setInventoryValuationTx with their evidence", () => {
  it("a location stock edit inserts or overwrites the row and records the override", () =>
    withFactoryWorld(async (w) => {
      const a = await item(w);
      const first = await db.transaction((tx) => updateInventoryTx(tx, w.locationId, a, "4", "2.5", "10", w.companyId));
      expect(first.valueDelta).toBe("10.00");
      expect(await row(w, w.locationId, a)).toEqual({ q: 4, rate: 2.5, value: 10 });
      const second = await db.transaction((tx) => updateInventoryTx(tx, w.locationId, a, "6", "3", "18", w.companyId));
      expect(second.valueDelta).toBe("8.00");
      expect(await row(w, w.locationId, a)).toEqual({ q: 6, rate: 3, value: 18 });
      expect(await overrides(w, a)).toEqual([
        { source_type: "location-inventory-update", bq: 0, bv: 0, aq: 4, ar: 2.5, av: 10 },
        { source_type: "location-inventory-update", bq: 4, bv: 10, aq: 6, ar: 3, av: 18 },
      ]);
    }));

  it("the cost-price import rewrites value at quantity x rate and records the override", () =>
    withFactoryWorld(async (w) => {
      const a = await item(w);
      await stock(w, w.locationId, a, "3", "1", "3");
      const [{ code }] = await w.q<{ code: string }>(`SELECT code FROM stock_items WHERE id = $1`, [a]);
      const result = await updateCostPricesByBarcode(w.locationId, w.companyId, [
        { barcode: code, costPrice: "1.115" },
      ]);
      expect(result.updated).toBe(1);
      expect(await row(w, w.locationId, a)).toEqual({ q: 3, rate: 1.115, value: 3.35 });
      expect(await overrides(w, a)).toEqual([
        { source_type: "location-cost-price-import", bq: 3, bv: 3, aq: 3, ar: 1.115, av: 3.35 },
      ]);
    }));
});

describe("stock-item merge and unmerge", () => {
  it("re-keys or sums the duplicate's rows, and a snapshot restore puts them back exactly", () =>
    withFactoryWorld(async (w) => {
      const kept = await item(w);
      const dup = await item(w);
      const second = await location(w);
      await stock(w, w.locationId, kept, "2", "2", "4");
      await stock(w, w.locationId, dup, "3", "3", "9");
      await stock(w, second, dup, "1", "5", "5");
      const before = await w.q(
        `SELECT stock_item_id AS "stockItemId", location_id AS "locationId", quantity::text AS quantity,
                average_rate::text AS "averageRate", total_value::text AS "totalValue"
           FROM inventory WHERE stock_item_id IN ($1, $2) ORDER BY id`,
        [kept, dup]
      );
      const snapshot = before.map((r) => ({
        stockItemId: Number(r.stockItemId),
        locationId: Number(r.locationId),
        quantity: String(r.quantity),
        averageRate: String(r.averageRate),
        totalValue: String(r.totalValue),
      }));

      const locked = await db.transaction((tx) =>
        mergeInventoryItemRowsTx(tx, { companyId: w.companyId, keptId: kept, duplicateId: dup })
      );
      // Locked in id order: the order the rows were created.
      expect(locked.map((r) => [r.stockItemId, r.locationId])).toEqual([
        [kept, w.locationId],
        [dup, w.locationId],
        [dup, second],
      ]);
      expect(await row(w, w.locationId, kept)).toEqual({ q: 5, rate: 2.6, value: 13 });
      expect(await row(w, second, kept)).toEqual({ q: 1, rate: 5, value: 5 });
      expect(await row(w, w.locationId, dup)).toBeNull();
      expect(await row(w, second, dup)).toBeNull();

      await db.transaction((tx) =>
        restoreInventoryRowsTx(tx, { companyId: w.companyId, stockItemIds: [kept, dup], snapshot })
      );
      expect(await row(w, w.locationId, kept)).toEqual({ q: 2, rate: 2, value: 4 });
      expect(await row(w, w.locationId, dup)).toEqual({ q: 3, rate: 3, value: 9 });
      expect(await row(w, second, dup)).toEqual({ q: 1, rate: 5, value: 5 });
      expect(await row(w, second, kept)).toBeNull();
    }));
});
