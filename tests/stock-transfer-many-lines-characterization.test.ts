/**
 * Stock transfers of many lines, written table by table: creating an order,
 * then editing, suspending and posting it again.
 *
 * The rows were recorded from the line-by-line save; the batched save must
 * leave exactly the same stock at every location, shortage layers, movement
 * journal, transfer lines, vouchers and journals.
 */
import { describe, expect, it } from "vitest";

import {
  finalizeOptionalStockTransfer,
  reopenStockTransferAsDraft,
  saveStockTransferLifecycle,
} from "../server/services/stock-transfer-lifecycle/stockTransferLifecycle";
import {
  addLocation,
  addStockItems,
  putOnShelf,
  SHELVES,
  startPerpetualInventory,
} from "./helpers/characterizationStock";
import { deleteStockTransferVoucher } from "../server/services/stock-transfer-deletion/stockTransferDeletion";
import { recordWorldQueries } from "./helpers/recordWorldQueries";
import { withFactoryWorld, type FactoryWorld } from "./helpers/rolledBackFactoryApp";
import { stockSaveSnapshot } from "./helpers/stockSaveSnapshot";

type Line = [source: "north" | "south", index: number, quantity: number | string, rate?: number | string];

async function depot(w: FactoryWorld, itemCount: number) {
  const { ids, names: items } = await addStockItems(w, itemCount);
  const north = await addLocation(w, "North");
  const south = await addLocation(w, "South");
  const shop = await addLocation(w, "Shop");
  for (const [index, id] of ids.entries()) {
    // Some items have no row at a source, and the destination is itself empty, short or unknown.
    if (index % 5 !== 4) await putOnShelf(w, north, id, SHELVES[index % SHELVES.length]);
    if (index % 2 === 0) await putOnShelf(w, south, id, SHELVES[(index + 3) % SHELVES.length]);
    if (index % 3 !== 2) await putOnShelf(w, shop, id, SHELVES[(index + 4) % SHELVES.length]);
  }
  await startPerpetualInventory(w);
  const sources = { north, south };
  const names = {
    companyId: w.companyId,
    items,
    locations: new Map([
      [w.locationId, "Yard"],
      [north, "North"],
      [south, "South"],
      [shop, "Shop"],
    ]),
  };
  const lines = (entries: Line[]) =>
    entries.map(([source, index, quantity, rate = "2.75"]) => ({
      sourceLocationId: sources[source],
      stockItemId: ids[index],
      quantity,
      rate,
    }));
  const order = (entries: Line[], extra: Record<string, unknown> = {}) => ({
    destinationLocationId: shop,
    voucherDate: "2026-06-15",
    notes: "",
    allowNegativeInventory: true,
    items: lines(entries),
    ...extra,
  });
  return { ids, sources, shop, names, lines, order, snapshot: () => stockSaveSnapshot(w.q, names) };
}

/** Every item from the north out of order, half from the south as well, and lines that repeat an item. */
const manyLines = (itemCount: number): Line[] => [
  ...Array.from({ length: itemCount }, (_unused, index): Line => {
    const reversed = itemCount - 1 - index;
    return ["north", reversed, reversed % 2 ? "1.5" : 2, (reversed + 0.45).toFixed(2)];
  }),
  ...Array.from({ length: Math.floor(itemCount / 2) }, (_unused, index): Line => ["south", index * 2, "1.25", 3]),
  ["north", 0, 60],
  ["north", 0, "45.25"],
  ["north", 1, "5.5"],
];

/** What the journal says the transfer still holds at each location: nothing once it is suspended or deleted. */
const openJournal = (w: FactoryWorld, transferId: number) =>
  w.q(
    `SELECT stock_item_id, location_id, SUM(quantity_delta) AS quantity
       FROM canonical_stock_movements
      WHERE company_id = $1 AND source_type = 'stock-transfer' AND source_id = $2
      GROUP BY stock_item_id, location_id
     HAVING SUM(quantity_delta) <> 0`,
    [w.companyId, String(transferId)]
  );

/** Post a transfer as the editor does: a shortage is asked about, then confirmed with the server's own token. */
async function postConfirmed(w: FactoryWorld, url: string, body: object) {
  const first = await w.agent.post(url).send(body);
  if (first.status !== 409) return first;
  expect(first.body.code, first.text).toBe("TRANSFER_CONFIRM_SHORTAGE");
  return w.agent.post(url).set("X-Transfer-Confirmation", first.body.confirmation).send(body);
}

describe("stock transfer of many lines", () => {
  it("creates the same rows from several sources, repeated items and missing or short stock", () =>
    withFactoryWorld(async (w) => {
      const d = await depot(w, 16);
      const res = await postConfirmed(w, "/api/stock-transfer-orders", d.order(manyLines(16)));
      expect(res.status, res.text).toBe(201);
      expect(
        res.body.items.map((item: Record<string, unknown>) => [
          d.names.items.get(Number(item.stockItemId)),
          d.names.locations.get(Number(item.sourceLocationId)),
          item.quantity,
          item.rate,
          item.totalAmount,
        ])
      ).toMatchSnapshot("response items");
      expect(await d.snapshot()).toMatchSnapshot("created");
    }));

  it("attaches the same rows to an existing voucher, costing unpriced lines from their source", () =>
    withFactoryWorld(async (w) => {
      const d = await depot(w, 16);
      const voucherId = await w.one(
        `INSERT INTO vouchers (company_id, voucher_number, voucher_type, voucher_date, total_amount)
         VALUES ($1, 'ST-EXISTING', 'Stock Transfer', '2026-06-15', '0') RETURNING id`,
        [w.companyId]
      );
      const lines = manyLines(16).map((line, index): Line => (index % 3 ? line : [line[0], line[1], line[2], "0"]));
      const body = { voucherId, destinationLocationId: d.shop, notes: "", items: d.lines(lines) };
      const missing = await w.agent
        .post("/api/stock-transfers")
        .send({ ...body, items: [...body.items, { ...body.items[0], sourceLocationId: 2147483000 }] });
      expect([missing.status, missing.body]).toEqual([
        404,
        { message: "Source location with ID 2147483000 not found" },
      ]);
      const res = await postConfirmed(w, "/api/stock-transfers", body);
      expect(res.status, res.text).toBe(201);
      expect(await d.snapshot()).toMatchSnapshot("attached");
    }));

  it("edits, suspends and posts the same transfer with the same rows", () =>
    withFactoryWorld(async (w) => {
      const d = await depot(w, 10);
      const created = await postConfirmed(w, "/api/stock-transfer-orders", d.order(manyLines(10)));
      expect(created.status, created.text).toBe(201);
      const transferId = Number(created.body.transfer.id);
      const voucherId = Number(created.body.voucher.id);
      await saveStockTransferLifecycle({
        companyId: w.companyId,
        transferId,
        destinationLocationId: d.shop,
        notes: "edited",
        items: d
          .lines([
            ["south", 0, 4],
            ["north", 0, 11],
            ["north", 3, 2, 6],
            ["north", 4, 3],
            ["south", 7, 1],
            ["north", 0, 1],
          ])
          .map((item) => ({ ...item, quantity: Number(item.quantity), rate: Number(item.rate) })),
      });
      expect(await d.snapshot()).toMatchSnapshot("edited");
      await reopenStockTransferAsDraft(w.companyId, voucherId);
      expect(await d.snapshot()).toMatchSnapshot("suspended");
      expect(await openJournal(w, transferId)).toEqual([]);
      await finalizeOptionalStockTransfer(w.companyId, voucherId);
      expect(await d.snapshot()).toMatchSnapshot("posted again");
    }));

  it("journals every line it brings back when a transfer with several sources and repeated lines is deleted", () =>
    withFactoryWorld(async (w) => {
      const d = await depot(w, 10);
      const created = await postConfirmed(w, "/api/stock-transfer-orders", d.order(manyLines(10)));
      expect(created.status, created.text).toBe(201);
      const transferId = Number(created.body.transfer.id);
      expect(await openJournal(w, transferId)).not.toEqual([]);
      await deleteStockTransferVoucher({ companyId: w.companyId, voucherId: Number(created.body.voucher.id) });
      expect(await openJournal(w, transferId)).toEqual([]);
    }));

  it("suspends and posts again a transfer whose items each come from one source", () =>
    withFactoryWorld(async (w) => {
      const d = await depot(w, 10);
      const single: Line[] = [
        ...manyLines(10).slice(0, 10),
        ["north", 0, 60],
        ["north", 0, "45.25"],
        ["north", 1, "5.5"],
      ];
      const created = await postConfirmed(w, "/api/stock-transfer-orders", d.order(single));
      expect(created.status, created.text).toBe(201);
      const voucherId = Number(created.body.voucher.id);
      await reopenStockTransferAsDraft(w.companyId, voucherId);
      expect(await d.snapshot()).toMatchSnapshot("suspended");
      await finalizeOptionalStockTransfer(w.companyId, voucherId);
      expect(await d.snapshot()).toMatchSnapshot("posted again");
    }));

  it("asks before one source runs short, and saves nothing until then", () =>
    withFactoryWorld(async (w) => {
      const d = await depot(w, 8);
      const before = await d.snapshot();
      const res = await w.agent.post("/api/stock-transfer-orders").send(
        d.order(
          [
            ["north", 0, 5],
            ["north", 1, 4],
            ["north", 1, 4],
            ["south", 4, 1],
          ],
          { allowNegativeInventory: false }
        )
      );
      expect(res.status).toBe(409);
      expect(res.body).toMatchObject({
        code: "TRANSFER_CONFIRM_SHORTAGE",
        shortages: [
          { source: d.sources.north, item: d.ids[1], available: "7", required: "8", closing: "-1" },
          { source: d.sources.south, item: d.ids[4], available: "0", required: "1", closing: "-1" },
        ],
      });
      expect(await d.snapshot()).toEqual(before);
    }));

  it("leaves nothing behind when the database rejects a later line", () =>
    withFactoryWorld(async (w) => {
      const d = await depot(w, 8);
      await w.q(`UPDATE inventory SET average_rate = 5000000000000, total_value = 0 WHERE stock_item_id = $1`, [
        d.ids[6],
      ]);
      const before = await d.snapshot();
      const res = await w.agent.post("/api/stock-transfer-orders").send(
        d.order([
          ["north", 0, 5],
          ["north", 1, 4],
          ["north", 6, 4],
          ["north", 7, 1],
        ])
      );
      expect(res.status, res.text).toBe(400);
      expect(await d.snapshot()).toEqual(before);
    }));

  it("does not repeat its statements for each of 40 lines", () =>
    withFactoryWorld(async (w) => {
      const d = await depot(w, 40);
      const lines = manyLines(40).slice(0, 40);
      const issued = await recordWorldQueries(w.client, async () => {
        expect((await postConfirmed(w, "/api/stock-transfer-orders", d.order(lines))).status).toBe(201);
      });
      // 850 when each line read, locked and wrote on its own.
      expect(issued.length).toBeLessThan(120);
    }));
});
