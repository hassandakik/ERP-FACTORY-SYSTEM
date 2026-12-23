/**
 * A POS sale of many lines, written table by table.
 *
 * The rows below were recorded from the line-by-line save; the batched save
 * must leave exactly the same stock, shortage layers, movement journal, sale
 * lines, vouchers and audit record, and refuse with the same message.
 */
import { describe, expect, it } from "vitest";

import { defined } from "@shared/defined";
import { db } from "../server/db";
import { createPosSaleItemsAndRelieveStock } from "../server/services/pos/createPosSaleItemsAndRelieveStock";
import { addStockItems, putOnShelf, SHELVES, startPerpetualInventory } from "./helpers/characterizationStock";
import { recordWorldQueries } from "./helpers/recordWorldQueries";
import { withFactoryWorld, type FactoryWorld } from "./helpers/rolledBackFactoryApp";
import { stockSaveSnapshot } from "./helpers/stockSaveSnapshot";

async function shop(w: FactoryWorld, itemCount: number) {
  const { ids, names: items } = await addStockItems(w, itemCount);
  for (const [index, id] of ids.entries()) {
    await putOnShelf(w, w.locationId, id, SHELVES[index % SHELVES.length]);
    if (index % 3 === 0) {
      await w.q(
        `INSERT INTO stock_item_location_prices (stock_item_id, location_id, selling_price) VALUES ($1, $2, $3)`,
        [id, w.locationId, (index + 1.5).toFixed(2)]
      );
    }
  }
  const cashId = await w.one(
    `INSERT INTO ledger_accounts (company_id, code, name, account_type, opening_balance, active)
     VALUES ($1, 'CASH', 'Cash', 'Cash', '0', TRUE) RETURNING id`,
    [w.companyId]
  );
  await startPerpetualInventory(w);
  const names = { companyId: w.companyId, locations: new Map([[w.locationId, "Yard"]]), items };
  const sale = (lines: Array<[index: number, quantity: number | string, rate: number | string]>) => ({
    locationId: w.locationId,
    paymentAccountType: "ledger",
    paymentAccountId: cashId,
    voucherDate: "2026-06-15",
    items: lines.map(([index, quantity, rate]) => ({ stockItemId: ids[index], quantity, rate })),
  });
  return { ids, names, sale, snapshot: () => stockSaveSnapshot(w.q, names) };
}

/** Every item once, out of order, then items sold again so a later line depends on an earlier one. */
const manyLines = (itemCount: number): Array<[number, number | string, number | string]> => [
  ...Array.from({ length: itemCount }, (_unused, index): [number, number | string, number | string] => {
    const reversed = itemCount - 1 - index;
    return [reversed, reversed % 2 ? "1.5" : 1, (reversed + 2.35).toFixed(2)];
  }),
  [0, 60, "3.10"],
  [0, "45.25", "3.05"],
  [1, "5.5", 2],
  [2, 2, "4.44"],
  [2, 3, "4.45"],
];

describe("POS sale of many lines", () => {
  it("writes the same rows for repeated, empty, short and residual-value items", () =>
    withFactoryWorld(async (w) => {
      const s = await shop(w, 16);
      const res = await w.agent.post("/api/pos/sales").send(s.sale(manyLines(16)));
      expect(res.status, res.text).toBe(200);
      expect(
        res.body.items.map((item: Record<string, unknown>) => ({
          ...item,
          stockItemId: s.names.items.get(Number(item.stockItemId)),
        }))
      ).toMatchSnapshot("response items");
      expect(await s.snapshot()).toMatchSnapshot("tables");
    }));

  it("writes the same rows for a supplier-partner sale line set", () =>
    withFactoryWorld(async (w) => {
      const s = await shop(w, 8);
      const voucherId = await w.one(
        `INSERT INTO vouchers (company_id, voucher_number, voucher_type, voucher_date, total_amount)
         VALUES ($1, 'SP-1', 'Sales', '2026-06-15', '1') RETURNING id`,
        [w.companyId]
      );
      const { items } = s.sale(manyLines(8));
      const inventoryValidation = items.map((item) => ({
        item,
        inventoryRecord: {
          id: 0,
          locationId: w.locationId,
          stockItemId: item.stockItemId,
          quantity: "0",
          averageRate: "0",
          itemName: null,
        },
        currentQty: 0,
        saleQty: Number(item.quantity),
        newQty: 0,
        currentRate: 0,
      }));
      const [txVoucher] = await db.query.vouchers.findMany({ where: (table, { eq }) => eq(table.id, voucherId) });
      const result = await db.transaction((tx) =>
        createPosSaleItemsAndRelieveStock(
          {
            inventoryValidation,
            parsedLocationId: w.locationId,
            canSellNegativeStock: true,
            currentCompanyId: w.companyId,
            txVoucher: defined(txVoucher, "voucher"),
            isSpCompany: true,
          },
          tx
        )
      );
      expect(result.relievedTotal.toFixed(2)).toMatchSnapshot("relieved");
      expect(await s.snapshot()).toMatchSnapshot("supplier-partner tables");
    }));

  it("refuses the whole sale when a repeated item runs out part way", () =>
    withFactoryWorld(async (w) => {
      const s = await shop(w, 8);
      const cashier = await w.agentFor("Accountant");
      const before = await s.snapshot();
      // Each line fits the shelf on its own; together the two lines of item 5 do not.
      const res = await cashier.post("/api/pos/sales").send(
        s.sale([
          [0, 5, 3],
          [5, 9, 20],
          [6, 1, 3],
          [1, 2, 3],
          [5, "0.75", 20],
        ])
      );
      expect([res.status, res.body]).toMatchSnapshot("refusal");
      expect(await s.snapshot()).toEqual({ ...before, audit: expect.anything() });
      const missing = await cashier.post("/api/pos/sales").send(s.sale([[3, 1, 3]]));
      expect([missing.status, missing.body]).toMatchSnapshot("no stock");
    }));

  it("leaves nothing behind when the database rejects a later line", () =>
    withFactoryWorld(async (w) => {
      const s = await shop(w, 8);
      // The journal's unit cost holds fewer digits than the shelf's rate, so this line fails after others were costed.
      await w.q(`UPDATE inventory SET average_rate = 5000000000000, total_value = 0 WHERE stock_item_id = $1`, [
        s.ids[6],
      ]);
      const before = await s.snapshot();
      const res = await w.agent.post("/api/pos/sales").send(
        s.sale([
          [0, 5, 3],
          [1, 2, 3],
          [6, 1, 3],
          [7, 1, 3],
        ])
      );
      expect(res.status, res.text).toBe(500);
      expect({ ...(await s.snapshot()), audit: null }).toEqual({ ...before, audit: null });
    }));

  it("reports how many statements a sale of 40 lines takes", () =>
    withFactoryWorld(async (w) => {
      const s = await shop(w, 40);
      const lines = manyLines(40).slice(0, 40);
      const small = await recordWorldQueries(w.client, async () => {
        expect((await w.agent.post("/api/pos/sales").send(s.sale(lines.slice(0, 5)))).status).toBe(200);
      });
      const startedAt = performance.now();
      const large = await recordWorldQueries(w.client, async () => {
        expect((await w.agent.post("/api/pos/sales").send(s.sale(lines))).status).toBe(200);
      });
      process.stderr.write(
        `STATEMENTS POS sale: 5 lines ${small.length}, 40 lines ${large.length}, ${Math.round(performance.now() - startedAt)} ms\n`
      );
    }));
});
