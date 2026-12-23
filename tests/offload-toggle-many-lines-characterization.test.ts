/**
 * Suspending and restoring an offload of many lines, written table by table.
 *
 * The rows were recorded from the line-by-line toggle; the batched toggle must
 * leave exactly the same stock, shortage layers, movement journal, offload
 * lines and journals, and undo everything when one line is refused.
 */
import { describe, expect, it } from "vitest";

import { addStockItems, putOnShelf, SHELVES, startPerpetualInventory } from "./helpers/characterizationStock";
import { recordWorldQueries } from "./helpers/recordWorldQueries";
import { withFactoryWorld, type FactoryWorld } from "./helpers/rolledBackFactoryApp";
import { stockSaveSnapshot } from "./helpers/stockSaveSnapshot";

type OffloadLine = { index: number; quantity: string; rate: string; total: string; moved?: string | null };

async function offloaded(w: FactoryWorld, itemCount: number, extra: OffloadLine[] = []) {
  const { ids, names: items } = await addStockItems(w, itemCount);
  for (const [index, id] of ids.entries()) {
    // Every ninth item has no stock row at all.
    if (index % 9 !== 8) await putOnShelf(w, w.locationId, id, SHELVES[index % SHELVES.length]);
  }
  await startPerpetualInventory(w);
  const supplierId = await w.one(
    `INSERT INTO suppliers (company_id, code, legal_name, email, active) VALUES ($1, 'SUP', 'Mill', '', TRUE) RETURNING id`,
    [w.companyId]
  );
  const containerId = await w.one(
    `INSERT INTO containers (company_id, container_number, supplier_id, status, import_date, offload_date)
     VALUES ($1, 'MANYLINES', $2, 'OFFLOADED', '2026-05-20', '2026-06-01') RETURNING id`,
    [w.companyId, supplierId]
  );
  const offloadId = await w.one(
    `INSERT INTO container_offloads (container_id, location_id, additional_cost_per_bale, total_bales, offloaded_at)
     VALUES ($1, $2, 0, 100, '2026-06-01T10:00:00Z') RETURNING id`,
    [containerId, w.locationId]
  );
  const lines: OffloadLine[] = [
    ...ids.map((_id, index) => ({
      index: itemCount - 1 - index,
      quantity: index % 2 ? "2.500" : "4",
      rate: "3.33",
      total: index % 2 ? "8.33" : "13.33",
      moved: index % 4 === 3 ? null : index % 4 === 2 ? "12.00" : undefined,
    })),
    { index: 0, quantity: "99", rate: "2.50", total: "247.51" },
    { index: 0, quantity: "20", rate: "2.60", total: "52.00" },
    { index: 1, quantity: "1.125", rate: "7.77", total: "8.74" },
    ...extra,
  ];
  for (const line of lines) {
    await w.q(
      `INSERT INTO container_offload_items (offload_id, stock_item_id, quantity, rate, total_value, value_moved)
       VALUES ($1, $2, $3, $4, $5, $6)`,
      [
        offloadId,
        ids[line.index],
        line.quantity,
        line.rate,
        line.total,
        line.moved === undefined ? line.total : line.moved,
      ]
    );
  }
  for (const number of ["DUTY-MANYLINES-1", "TRANS-MANYLINES-2"]) {
    await w.q(
      `INSERT INTO vouchers (company_id, voucher_number, voucher_type, voucher_date, total_amount)
       VALUES ($1, $2, 'Journal', '2026-06-01', '25')`,
      [w.companyId, number]
    );
  }
  const names = { companyId: w.companyId, items, locations: new Map([[w.locationId, "Yard"]]) };
  return {
    toggle: () => w.agent.post(`/api/offloads/${offloadId}/toggle-optional`).send({}),
    snapshot: () => stockSaveSnapshot(w.q, names),
    lineCount: lines.length,
  };
}

describe("offload toggle of many lines", () => {
  it("suspends and restores with the same rows for repeated, missing, short and legacy lines", () =>
    withFactoryWorld(async (w) => {
      const o = await offloaded(w, 18);
      const suspended = await o.toggle();
      expect([suspended.status, suspended.body]).toMatchSnapshot("suspend response");
      expect(await o.snapshot()).toMatchSnapshot("suspended");
      const restored = await o.toggle();
      expect([restored.status, restored.body]).toMatchSnapshot("restore response");
      expect(await o.snapshot()).toMatchSnapshot("restored");
    }));

  it("leaves nothing behind when a later line has no quantity", () =>
    withFactoryWorld(async (w) => {
      const o = await offloaded(w, 6, [{ index: 2, quantity: "0", rate: "1", total: "0" }]);
      const before = await o.snapshot();
      const res = await o.toggle();
      expect([res.status, res.body]).toMatchSnapshot("refusal");
      expect(await o.snapshot()).toEqual(before);
    }));

  it("reports how many statements a toggle of 43 lines takes", () =>
    withFactoryWorld(async (w) => {
      const o = await offloaded(w, 40);
      const counts: string[] = [];
      for (const action of ["suspend", "restore"]) {
        const startedAt = performance.now();
        const issued = await recordWorldQueries(w.client, async () => {
          expect((await o.toggle()).status).toBe(200);
        });
        counts.push(`${action} ${issued.length} in ${Math.round(performance.now() - startedAt)} ms`);
        if (process.env.SQL_DUMP) {
          (await import("node:fs")).writeFileSync(`${process.env.SQL_DUMP}.${action}`, JSON.stringify(issued));
        }
      }
      process.stderr.write(`STATEMENTS toggle ${o.lineCount} lines: ${counts.join(", ")}\n`);
    }));
});
