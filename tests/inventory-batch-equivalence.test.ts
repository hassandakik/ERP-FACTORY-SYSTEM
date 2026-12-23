/**
 * A document batch (server/services/inventory/stock-batch/inventoryBatch.ts)
 * must leave the stock rows, the shortage layers and every movement's result
 * exactly as adjustInventory / receiveInventoryAtValue /
 * reverseInventoryByExactValue leave them line by line.
 *
 * The same movements, drawn from a fixed seed, run on two identical sets of
 * items: one line by line, the other in batches of several lines.
 */
import { describe, expect, it } from "vitest";

import { db } from "../server/db";
import { adjustInventory, receiveInventoryAtValue, reverseInventoryByExactValue } from "../server/inventoryHelper";
import { openInventoryBatchTx } from "../server/services/inventory/stock-batch/openInventoryBatch";
import { addStockItems } from "./helpers/characterizationStock";
import { withFactoryWorld, type FactoryWorld } from "./helpers/rolledBackFactoryApp";

const ITEMS = 6;

/** Deterministic numbers in [0, 1). */
function sequence(seed: number) {
  let state = seed;
  return () => {
    state = (state * 1103515245 + 12345) % 2147483648;
    return state / 2147483648;
  };
}

type Movement =
  | { kind: "adjust"; item: number; quantity: number; rate: number | undefined; source: string }
  | { kind: "receive"; item: number; quantity: string; value: string; source: string }
  | { kind: "reverse"; item: number; quantity: number; value: string; source: string };

function movements(count: number, seed: number): Movement[] {
  const next = sequence(seed);
  const kinds = ["adjust", "adjust", "receive", "reverse"] as const;
  return Array.from({ length: count }, (_, index): Movement => {
    const kind = kinds[Math.floor(next() * kinds.length)];
    const item = Math.floor(next() * ITEMS);
    const quantity = Math.round(next() * 12000) / 1000;
    const value = (next() * 90).toFixed(2);
    const source = `line-${index}`;
    if (kind === "adjust") {
      return {
        kind,
        item,
        quantity: next() < 0.6 ? -quantity : quantity,
        rate: next() < 0.3 ? undefined : Math.round(next() * 900) / 100,
        source,
      };
    }
    if (kind === "receive") return { kind, item, quantity: quantity.toFixed(3), value, source };
    return { kind, item, quantity, value, source };
  });
}

async function stored(w: FactoryWorld, ids: number[]) {
  const position = (row: { stock_item_id: number }) => ids.indexOf(row.stock_item_id);
  const rows = await w.q(
    `SELECT stock_item_id, quantity, average_rate, total_value FROM inventory WHERE stock_item_id = ANY($1)`,
    [ids]
  );
  const layers = await w.q(
    `SELECT stock_item_id, qty, provisional_rate, source_voucher_type FROM inventory_negative_layers
      WHERE stock_item_id = ANY($1) ORDER BY id`,
    [ids]
  );
  const byItem = (list: typeof rows) =>
    list
      .map((row) => ({ ...row, stock_item_id: position(row as { stock_item_id: number }) }))
      .sort((a, b) => a.stock_item_id - b.stock_item_id);
  return { rows: byItem(rows), layers: byItem(layers) };
}

async function lineByLine(w: FactoryWorld, ids: number[], lines: Movement[]) {
  return db.transaction(async (tx) => {
    const results = [];
    for (const line of lines) {
      const stockItemId = ids[line.item];
      if (line.kind === "adjust") {
        results.push(
          await adjustInventory(tx, w.locationId, stockItemId, line.quantity, w.companyId, line.rate, line.source)
        );
      } else if (line.kind === "receive") {
        results.push(
          await receiveInventoryAtValue(tx, {
            locationId: w.locationId,
            stockItemId,
            quantity: line.quantity,
            value: line.value,
            companyId: w.companyId,
            sourceVoucherType: line.source,
            captureExactReceiptImage: true,
          })
        );
      } else {
        results.push(
          await reverseInventoryByExactValue(
            tx,
            w.locationId,
            stockItemId,
            line.quantity,
            line.value,
            w.companyId,
            line.source
          )
        );
      }
    }
    return results;
  });
}

async function batched(w: FactoryWorld, ids: number[], lines: Movement[]) {
  return db.transaction(async (tx) => {
    // A reversal never opens a row, so only an adjusted or received item may need one.
    const opened = new Set(lines.filter((line) => line.kind !== "reverse").map((line) => line.item));
    const createMissing = lines.every((line) => opened.has(line.item));
    const batch = await openInventoryBatchTx(tx, {
      companyId: w.companyId,
      keys: lines.map((line) => ({ locationId: w.locationId, stockItemId: ids[line.item] })),
      createMissing,
    });
    const results = lines.map((line) => {
      const row = { locationId: w.locationId, stockItemId: ids[line.item], sourceVoucherType: line.source };
      if (line.kind === "adjust") {
        return batch.adjust({ ...row, deltaQty: line.quantity, incomingRate: line.rate });
      }
      if (line.kind === "receive") {
        return batch.receiveAtValue({
          ...row,
          quantity: line.quantity,
          value: line.value,
          captureExactReceiptImage: true,
        });
      }
      return batch.reverseExact({ ...row, quantity: line.quantity, value: line.value });
    });
    await batch.flush();
    return results;
  });
}

describe("inventory batch", () => {
  it("costs, settles and records the same movements exactly as line by line", () =>
    withFactoryWorld(async (w) => {
      const seeds = [7, 41, 1999];
      const { ids } = await addStockItems(w, ITEMS * 2 * seeds.length);
      for (const seed of seeds) {
        const single = ids.splice(0, ITEMS);
        const grouped = ids.splice(0, ITEMS);
        // Every row exists before the batches that also reverse; the first group opens them.
        const opening: Movement[] = Array.from({ length: ITEMS }, (_, item) => ({
          kind: "adjust",
          item,
          quantity: item % 2 ? 4.125 : -2.5,
          rate: 3.33,
          source: "opening",
        }));
        const lines = [...opening, ...movements(90, seed)];
        for (let start = 0; start < lines.length; start += 12) {
          const group = lines.slice(start, start + 12);
          expect(await batched(w, grouped, group)).toEqual(await lineByLine(w, single, group));
          expect(await stored(w, grouped)).toEqual(await stored(w, single));
        }
      }
    }));

  it("refuses to leave an empty stock row for an item no line moved", () =>
    withFactoryWorld(async (w) => {
      const { ids } = await addStockItems(w, 1);
      await expect(
        db.transaction(async (tx) => {
          const batch = await openInventoryBatchTx(tx, {
            companyId: w.companyId,
            keys: [{ locationId: w.locationId, stockItemId: ids[0] }],
            createMissing: true,
          });
          await batch.flush();
        })
      ).rejects.toThrow("inventory-batch-unmoved-placeholder");
      expect(await stored(w, ids)).toEqual({ rows: [], layers: [] });
    }));
});
