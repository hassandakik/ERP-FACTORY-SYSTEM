/**
 * The POS sale reversal and the older container offload keep every figure.
 *
 * The inventory service now writes these balances. The expected rows were
 * recorded from the direct writes it replaced (same scenarios, old code), at
 * the full scale of the columns.
 */
import { describe, expect, it } from "vitest";
import Decimal from "decimal.js";

import { withFactoryWorld, type FactoryWorld } from "./helpers/rolledBackFactoryApp";
import { db } from "../server/db";
import { offloadContainer } from "../server/storage/containers-store/offload";
import {
  restorePosSaleInventoryForReversal,
  reverseOriginalSaleInventory,
} from "../server/services/pos/edit/reverseOriginalSaleInventory";

let seq = 0;

const item = (w: FactoryWorld) =>
  w.one(
    `INSERT INTO stock_items (company_id, code, name, uom) VALUES ($1, $2::varchar, $2::text, 'PCS') RETURNING id`,
    [w.companyId, `${w.tag}-W${++seq}`]
  );

const stock = (w: FactoryWorld, stockItemId: number, [quantity, rate, value]: readonly string[]) =>
  w.one(
    `INSERT INTO inventory (company_id, location_id, stock_item_id, quantity, average_rate, total_value)
     VALUES ($1, $2, $3, $4, $5, $6) RETURNING id`,
    [w.companyId, w.locationId, stockItemId, quantity, rate, value]
  );

/** "quantity @ average rate = value", exactly as stored. */
async function balance(w: FactoryWorld, stockItemId: number) {
  const [row] = await w.q<{ balance: string }>(
    `SELECT quantity || ' @ ' || average_rate || ' = ' || total_value AS balance
       FROM inventory WHERE company_id = $1 AND location_id = $2 AND stock_item_id = $3`,
    [w.companyId, w.locationId, stockItemId]
  );
  return row?.balance ?? null;
}

const layer = (w: FactoryWorld, stockItemId: number, quantity: string, source: string, voucherId: number | null) =>
  w.q(
    `INSERT INTO inventory_negative_layers
       (company_id, location_id, stock_item_id, qty, provisional_rate, source_voucher_type, source_voucher_id)
     VALUES ($1, $2, $3, $4, 7, $5, $6)`,
    [w.companyId, w.locationId, stockItemId, quantity, source, voucherId]
  );

const layers = async (w: FactoryWorld, stockItemId: number) =>
  (
    await w.q<{ layer: string }>(
      `SELECT source_voucher_type || ' ' || qty AS layer FROM inventory_negative_layers
        WHERE stock_item_id = $1 ORDER BY id`,
      [stockItemId]
    )
  ).map((row) => row.layer);

const saleVoucher = (w: FactoryWorld, locationId: number | null = w.locationId) =>
  w.one(
    `INSERT INTO vouchers (company_id, voucher_number, voucher_type, voucher_date, total_amount, location_id)
     VALUES ($1, $2, 'Sales', '2026-05-01', 0, $3) RETURNING id`,
    [w.companyId, `${w.tag}-S${++seq}`, locationId]
  );

describe("taking back a point-of-sale issue", () => {
  const ROWS = {
    "on hand": ["10", "3.3333333", "33.33"],
    "empty, rate kept": ["0", "4.5", "0"],
    "empty, residual value": ["0", "4.5", "1.25"],
    "short, smaller than the sale": ["-3", "6.1234567", "-18.37"],
    "short, same as the sale": ["-7", "6.1234567", "-42.86"],
    "short, larger than the sale": ["-12.5", "6.1234567", "-76.54"],
    "short, holding no value": ["-3", "6", "0"],
    "on hand, negative value": ["2", "-1.5", "-3"],
  } as const;
  const VALUES = {
    exact: { value: new Decimal("41.119"), exact: true },
    estimate: { value: new Decimal("41.119"), exact: false },
    "current cost": {},
    "negative value": { value: new Decimal("-5"), exact: true },
  };

  it("leaves the same quantity, rate and value from every starting balance", () =>
    withFactoryWorld(async (w) => {
      const outcome: Record<string, string> = {};
      const voucherId = await saleVoucher(w);
      for (const [rowName, start] of Object.entries(ROWS)) {
        for (const [valueName, value] of Object.entries(VALUES)) {
          const stockItemId = await item(w);
          await stock(w, stockItemId, start);
          const result = await db.transaction((tx) =>
            restorePosSaleInventoryForReversal(tx, {
              companyId: w.companyId,
              locationId: w.locationId,
              stockItemId,
              quantity: 7,
              voucherId,
              ...value,
            })
          );
          const reported = [
            result.previousQuantity,
            result.previousTotalValue,
            result.newQuantity,
            result.newTotalValue,
            result.averageRate,
          ];
          outcome[`${rowName} / ${valueName}`] = `${await balance(w, stockItemId)} (${reported.join(", ")})`;
        }
      }
      expect(outcome).toMatchInlineSnapshot(`
        {
          "empty, rate kept / current cost": "7.000 @ 4.5000000 = 31.50 (0, 0, 7, 31.5, 4.5)",
          "empty, rate kept / estimate": "7.000 @ 5.8742857 = 41.12 (0, 0, 7, 41.12, 5.8742857142857146)",
          "empty, rate kept / exact": "7.000 @ 5.8742857 = 41.12 (0, 0, 7, 41.12, 5.8742857142857146)",
          "empty, rate kept / negative value": "7.000 @ 4.5000000 = 0.00 (0, 0, 7, 0, 4.5)",
          "empty, residual value / current cost": "7.000 @ 4.5000000 = 31.50 (0, 1.25, 7, 31.5, 4.5)",
          "empty, residual value / estimate": "7.000 @ 5.8742857 = 41.12 (0, 1.25, 7, 41.12, 5.8742857142857146)",
          "empty, residual value / exact": "7.000 @ 6.0528571 = 42.37 (0, 1.25, 7, 42.37, 6.0528571428571425)",
          "empty, residual value / negative value": "7.000 @ 0.1785714 = 1.25 (0, 1.25, 7, 1.25, 0.17857142857142858)",
          "on hand / current cost": "17.000 @ 3.3329412 = 56.66 (10, 33.33, 17, 56.66, 3.3329411764705883)",
          "on hand / estimate": "17.000 @ 4.3794118 = 74.45 (10, 33.33, 17, 74.45, 4.379411764705883)",
          "on hand / exact": "17.000 @ 4.3794118 = 74.45 (10, 33.33, 17, 74.45, 4.379411764705883)",
          "on hand / negative value": "17.000 @ 1.9605882 = 33.33 (10, 33.33, 17, 33.33, 1.9605882352941177)",
          "on hand, negative value / current cost": "9.000 @ 0.0000000 = 0.00 (2, -3, 9, 0, 0)",
          "on hand, negative value / estimate": "9.000 @ 4.5688889 = 41.12 (2, -3, 9, 41.12, 4.568888888888889)",
          "on hand, negative value / exact": "9.000 @ 4.2355556 = 38.12 (2, -3, 9, 38.12, 4.235555555555556)",
          "on hand, negative value / negative value": "9.000 @ 0.0000000 = -3.00 (2, -3, 9, -3, 0)",
          "short, holding no value / current cost": "4.000 @ 6.0000000 = 24.00 (-3, 0, 4, 24, 6)",
          "short, holding no value / estimate": "4.000 @ 5.8750000 = 23.50 (-3, 0, 4, 23.5, 5.875)",
          "short, holding no value / exact": "4.000 @ 10.2800000 = 41.12 (-3, 0, 4, 41.12, 10.28)",
          "short, holding no value / negative value": "4.000 @ 6.0000000 = 0.00 (-3, 0, 4, 0, 6)",
          "short, larger than the sale / current cost": "-5.500 @ 6.1234567 = 0.00 (-12.5, -76.54, -5.5, 0, 6.1234567)",
          "short, larger than the sale / estimate": "-5.500 @ 6.1234567 = 0.00 (-12.5, -76.54, -5.5, 0, 6.1234567)",
          "short, larger than the sale / exact": "-5.500 @ 6.4400000 = -35.42 (-12.5, -76.54, -5.5, -35.42, 6.44)",
          "short, larger than the sale / negative value": "-5.500 @ 13.9163636 = -76.54 (-12.5, -76.54, -5.5, -76.54, 13.916363636363636)",
          "short, same as the sale / current cost": "0.000 @ 6.1234567 = 0.00 (-7, -42.86, 0, 0, 6.1234567)",
          "short, same as the sale / estimate": "0.000 @ 6.1234567 = 0.00 (-7, -42.86, 0, 0, 6.1234567)",
          "short, same as the sale / exact": "0.000 @ 6.1234567 = -1.74 (-7, -42.86, 0, -1.74, 6.1234567)",
          "short, same as the sale / negative value": "0.000 @ 6.1234567 = -42.86 (-7, -42.86, 0, -42.86, 6.1234567)",
          "short, smaller than the sale / current cost": "4.000 @ 6.1225000 = 24.49 (-3, -18.37, 4, 24.49, 6.1225)",
          "short, smaller than the sale / estimate": "4.000 @ 5.8750000 = 23.50 (-3, -18.37, 4, 23.5, 5.875)",
          "short, smaller than the sale / exact": "4.000 @ 5.6875000 = 22.75 (-3, -18.37, 4, 22.75, 5.6875)",
          "short, smaller than the sale / negative value": "4.000 @ 6.1234567 = -18.37 (-3, -18.37, 4, -18.37, 6.1234567)",
        }
      `);
    }));

  it("releases the sale's own shortage first, then the oldest, and only what it resolves", () =>
    withFactoryWorld(async (w) => {
      const voucherId = await saleVoucher(w);
      const restore = (stockItemId: number, quantity: number) =>
        db.transaction((tx) =>
          restorePosSaleInventoryForReversal(tx, {
            companyId: w.companyId,
            locationId: w.locationId,
            stockItemId,
            quantity,
            voucherId,
            value: new Decimal("10"),
          })
        );
      const short = await item(w);
      await stock(w, short, ["-9", "7", "-63"]);
      await layer(w, short, "4", "older", null);
      await layer(w, short, "2", "pos-sale", voucherId);
      await layer(w, short, "3", "newer", null);
      const steps = [];
      for (const quantity of [1.5, 2.5, 20]) {
        await restore(short, quantity);
        steps.push([await balance(w, short), await layers(w, short)]);
      }
      // A row that is not short keeps its unrelated layer.
      const held = await item(w);
      await stock(w, held, ["5", "7", "35"]);
      await layer(w, held, "4", "older", null);
      await restore(held, 1);
      steps.push([await balance(w, held), await layers(w, held)]);
      expect(steps).toMatchInlineSnapshot(`
        [
          [
            "-7.500 @ 7.0666667 = -53.00",
            [
              "older 4.000",
              "pos-sale 0.500",
              "newer 3.000",
            ],
          ],
          [
            "-5.000 @ 8.6000000 = -43.00",
            [
              "older 2.000",
              "newer 3.000",
            ],
          ],
          [
            "15.000 @ 8.6000000 = -33.00",
            [],
          ],
          [
            "6.000 @ 7.5000000 = 45.00",
            [
              "older 4.000",
            ],
          ],
        ]
      `);
    }));

  it("journals each changed line once, and refuses a sale it cannot place", () =>
    withFactoryWorld(async (w) => {
      const stockItemId = await item(w);
      await stock(w, stockItemId, ["-2", "8", "-16"]);
      const voucherId = await saleVoucher(w);
      const line = (id: number, quantity: string, valueMoved: string) => ({
        id,
        stockItemId,
        quantity,
        costPrice: "8",
        valueMoved,
      });
      const lines = [line(910001, "3", "24.05"), line(910002, "1", "8.00")];
      const reverse = (locationId: number | null = w.locationId, revision = 1, rows = lines) =>
        db.transaction((tx) =>
          reverseOriginalSaleInventory(tx, { id: voucherId, companyId: w.companyId, locationId }, rows, revision)
        );
      const journal = () =>
        w.q(
          `SELECT movement_kind AS kind, quantity_delta::float8 AS quantity, unit_cost::float8 AS cost
             FROM canonical_stock_movements WHERE company_id = $1 AND source_id = $2 ORDER BY id`,
          [w.companyId, String(voucherId)]
        );

      const first = [(await reverse()).toFixed(2), await balance(w, stockItemId), await journal()];
      // The same revision again: the route locks the voucher and bumps the
      // revision, so a repeat here moves the row but never a second journal line.
      const repeated = [(await reverse()).toFixed(2), await balance(w, stockItemId), (await journal()).length];
      const nextEdit = [
        (await reverse(w.locationId, 2)).toFixed(2),
        await balance(w, stockItemId),
        (await journal()).length,
      ];
      expect([first, repeated, nextEdit]).toMatchInlineSnapshot(`
        [
          [
            "32.05",
            "2.000 @ 8.0250000 = 16.05",
            [
              {
                "cost": 8,
                "kind": "receipt",
                "quantity": 3,
              },
              {
                "cost": 8,
                "kind": "receipt",
                "quantity": 1,
              },
            ],
          ],
          [
            "32.05",
            "6.000 @ 8.0166667 = 48.10",
            2,
          ],
          [
            "32.05",
            "10.000 @ 8.0150000 = 80.15",
            4,
          ],
        ]
      `);

      const before = await balance(w, stockItemId);
      await expect(reverse(null)).rejects.toMatchObject({ code: "POS_SALE_REVERSAL_INVENTORY_MISSING" });
      const unstocked = { ...line(910003, "1", "8.00"), stockItemId: await item(w) };
      await expect(reverse(w.locationId, 3, [lines[0], unstocked])).rejects.toMatchObject({
        code: "POS_SALE_REVERSAL_INVENTORY_MISSING",
      });
      await expect(reverse(w.locationId, 3, [line(910004, "0", "0")])).rejects.toMatchObject({
        code: "POS_SALE_REVERSAL_QUANTITY_INVALID",
      });
      // A refused reversal leaves nothing behind, the lines before it included.
      expect(await balance(w, stockItemId)).toBe(before);
    }));
});

describe("the older container offload", () => {
  it("re-prices corrected stock and receives the shipment at the figures it always did", () =>
    withFactoryWorld(async (w) => {
      const supplierId = await w.one(
        `INSERT INTO suppliers (company_id, code, legal_name, email, active) VALUES ($1, $2::varchar, $2::text, 'a@example.test', true) RETURNING id`,
        [w.companyId, `${w.tag}SUP`]
      );
      const containerId = await w.one(
        `INSERT INTO containers (company_id, container_number, supplier_id, status, import_date, charges_total)
         VALUES ($1, $2, $3, 'OTW', '2026-05-01', 0) RETURNING id`,
        [w.companyId, `${w.tag}C`, supplierId]
      );
      const poId = await w.one(
        `INSERT INTO purchase_orders (company_id, po_number, container_id, supplier_id, currency, status)
         VALUES ($1, $2, $3, $4, 'USD', 'Open') RETURNING id`,
        [w.companyId, `${w.tag}PO`, containerId, supplierId]
      );
      const STARTS: Record<string, readonly string[] | null> = {
        "corrected, then received": ["4", "2.5", "10"],
        "no row yet": null,
        "on hand": ["3", "3.3333333", "10"],
        "short, covered": ["-2", "7", "-14"],
        "short, not covered": ["-9", "7", "-63"],
        "corrected but short": ["-1", "7", "-7"],
      };
      const items = new Map<string, number>();
      for (const [name, start] of Object.entries(STARTS)) {
        const stockItemId = await item(w);
        items.set(name, stockItemId);
        if (start) await stock(w, stockItemId, start);
        await w.q(
          `INSERT INTO po_line_items (po_id, stock_item_id, item_name, quantity, rate, line_total) VALUES ($1, $2, $3, 3, 5, 15)`,
          [poId, stockItemId, name]
        );
      }
      const notShipped = await item(w);
      await stock(w, notShipped, ["6", "1", "6"]);
      const correct = (name: string, correctRate: number) => ({
        stockItemId: items.get(name) ?? notShipped,
        correctRate,
      });
      await offloadContainer(containerId, w.locationId, "10", null, "0", null, null, "0", "0", null, [], "2026-05-02", [
        correct("corrected, then received", 3.1234567),
        correct("corrected but short", 9),
        correct("on hand", 0),
        correct("not shipped", 4),
      ]);
      const after: Record<string, string | null> = { "not shipped": await balance(w, notShipped) };
      for (const [name, stockItemId] of items) after[name] = await balance(w, stockItemId);
      expect(after).toMatchInlineSnapshot(`
        {
          "corrected but short": "2.000 @ 5.5566670 = 11.11",
          "corrected, then received": "7.000 @ 4.1657140 = 29.16",
          "no row yet": "3.000 @ 5.5566670 = 16.67",
          "not shipped": "6.000 @ 1.0000000 = 6.00",
          "on hand": "6.000 @ 4.4450000 = 26.67",
          "short, covered": "1.000 @ 5.5566670 = 5.56",
          "short, not covered": "-6.000 @ 5.5566670 = -33.34",
        }
      `);
    }));
});
