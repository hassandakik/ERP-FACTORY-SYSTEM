/**
 * Receiving a linked container of many items, written table by table.
 *
 * The rows were recorded from the line-by-line receipt; the batched receipt
 * must leave exactly the same stock, shortage settlements, movement journal,
 * receipt lines, stock evidence and journals, and undo everything on refusal.
 */
import { describe, expect, it } from "vitest";

import { receiveLinkedTrade } from "../server/services/intercompany/receipt";
import { addStockItems, putOnShelf, SHELVES } from "./helpers/characterizationStock";
import { createIntercompanyTradeWorld, type IntercompanyTradeWorld } from "./helpers/intercompanyTradeFixture";
import { recordWorldQueries } from "./helpers/recordWorldQueries";
import { withRolledBackPool } from "./helpers/routedPoolClient";
import { stockSaveSnapshot } from "./helpers/stockSaveSnapshot";

let sequence = 0;

/** A linked trade whose purchase orders carry `itemCount` further lines, the first item twice. */
async function container(w: IntercompanyTradeWorld, itemCount: number, landed: number) {
  const trade = await w.trade("M");
  const seeder = { one: w.one, q: w.q, companyId: w.destinationCompanyId };
  const { ids, names: items } = await addStockItems(seeder, itemCount);
  items.set(w.stockItemId, "FIXTURE");
  const locationId = await w.one(
    `INSERT INTO locations (company_id, code, name) VALUES ($1, $2, 'Yard') RETURNING id`,
    [w.destinationCompanyId, `${w.tag}Y`]
  );
  const inventoryAccountId = await w.one(
    `INSERT INTO ledger_accounts (company_id, code, name, account_type)
     VALUES ($1, 'INVENTORY', 'Inventory', 'Asset') RETURNING id`,
    [w.destinationCompanyId]
  );
  const line = (poId: number, stockItemId: number, quantity: string, total: string) =>
    w.one(
      `INSERT INTO po_line_items (po_id, stock_item_id, item_name, quantity, rate, line_total)
       VALUES ($1, $2, 'Bales', $3::numeric, ROUND($4::numeric / $3::numeric, 6), $4::numeric) RETURNING id`,
      [poId, stockItemId, quantity, total]
    );
  // Fixture rows only: linked purchase lines are otherwise immutable.
  await w.q(`SET LOCAL session_replication_role = replica`);
  let remaining = landed;
  for (const [index, stockItemId] of [...ids, ids[0]].entries()) {
    const quantity = index % 2 ? "2.500" : "3";
    const total = 7 + index;
    remaining -= total;
    const sourceLineId = await line(trade.sourcePoId, stockItemId, quantity, String(total));
    const destinationLineId = await line(trade.destinationPoId, stockItemId, quantity, String(total));
    await w.q(
      `INSERT INTO intercompany_trade_line_links (trade_id, source_line_id, destination_line_id, original_excel_row)
       VALUES ($1, $2, $3, $4)`,
      [trade.tradeId, sourceLineId, destinationLineId, index + 2]
    );
  }
  await w.q(`UPDATE po_line_items SET line_total = $1::numeric, rate = $1::numeric WHERE id = ANY($2::int[])`, [
    remaining,
    [trade.sourceLineId, trade.destinationLineId],
  ]);
  await w.q(`SET LOCAL session_replication_role = DEFAULT`);
  const names = { companyId: w.destinationCompanyId, items, locations: new Map([[locationId, "Yard"]]) };
  const receive = (allowStockVariance?: boolean) =>
    receiveLinkedTrade(
      {
        tradeId: trade.tradeId,
        expectedVersion: 1,
        requestKey: `many-lines-${process.pid}-${++sequence}`,
        postingDate: "2026-06-20",
        locationId,
        inventoryAccountId,
        arrivalEvidence: "Gate pass 4411 signed",
        reason: "Container arrived",
        confirmPhysicalArrival: true,
        confirmNoAdditionalUnpostedCharges: true,
        ...(allowStockVariance ? { allowStockVariance } : {}),
      },
      w.identity(w.destinationCompanyId, "Owner")
    );
  const shelve = async (indexes: number[]) => {
    for (const index of indexes) await putOnShelf(seeder, locationId, ids[index], SHELVES[index % SHELVES.length]);
  };
  const snapshot = async () => ({
    ...(await stockSaveSnapshot(w.q, names)),
    evidenceOfOtherItems: (
      await w.q(
        `SELECT line FROM intercompany_audit_events e, jsonb_array_elements(e.payload->'stockEvidence') AS line
           JOIN canonical_stock_movements m ON m.id = (line->>'movementId')::bigint
          WHERE e.source_company_id = $1 AND m.stock_item_id <> (line->>'stockItemId')::int`,
        [w.sourceCompanyId]
      )
    ).length,
    receiptItems: (
      await w.q(
        `SELECT ri.stock_item_id, ri.quantity, ri.landed_value, ri.value_moved, m.stock_item_id = ri.stock_item_id AS own_movement
           FROM intercompany_destination_receipt_items ri JOIN canonical_stock_movements m ON m.id = ri.canonical_movement_id
          WHERE m.company_id = $1 ORDER BY ri.id`,
        [w.destinationCompanyId]
      )
    ).map((row) => ({ ...row, stock_item_id: items.get(Number(row.stock_item_id)) })),
    evidence: (
      await w.q<{ evidence: Array<Record<string, unknown>> }>(
        `SELECT payload->'stockEvidence' AS evidence FROM intercompany_audit_events
          WHERE event_type = 'intercompany-destination-stock-received' AND source_company_id = $1`,
        [w.sourceCompanyId]
      )
    ).flatMap((row) =>
      row.evidence.map((entry) => ({
        ...entry,
        companyId: "#",
        receiptId: "#",
        locationId: "Yard",
        // The digest covers the ids; the movement must still be this item's own.
        digest: typeof entry.digest,
        movementId: "#",
        stockItemId: items.get(Number(entry.stockItemId)),
      }))
    ),
  });
  return { receive, shelve, snapshot };
}

const world = <T>(landed: number, work: (w: IntercompanyTradeWorld) => Promise<T>) =>
  withRolledBackPool(async (client) => work(await createIntercompanyTradeWorld(client, { landed: landed.toFixed(2) })));

describe("linked receipt of many lines", () => {
  it("receives into new, stocked, empty and short rows with the same rows and evidence", () =>
    world(700, async (w) => {
      const c = await container(w, 17, 700);
      await c.shelve([0, 1, 2, 3, 4, 5, 6, 7, 12, 13]);
      const result = await c.receive(true);
      expect(result).toMatchObject({ landedCost: "700.00", replayed: false });
      expect(await c.snapshot()).toMatchSnapshot("received");
    }));

  it("leaves nothing behind when the database rejects a later line", () =>
    world(500, async (w) => {
      const c = await container(w, 9, 500);
      await c.shelve([0, 1, 2, 3]);
      const before = await c.snapshot();
      // Dearer items come first in the allocation order, so some lines are written before one is refused.
      await w.q(`ALTER TABLE canonical_stock_movements ADD CONSTRAINT refuse_small CHECK (unit_cost < 5.5) NOT VALID`);
      await expect(c.receive()).rejects.toThrow();
      expect(await c.snapshot()).toEqual(before);
    }));

  it("reports how many statements a receipt of 40 items takes", () =>
    withRolledBackPool(async (client) => {
      const w = await createIntercompanyTradeWorld(client, { landed: "4000.00" });
      const c = await container(w, 40, 4000);
      const startedAt = performance.now();
      const issued = await recordWorldQueries(client, () => c.receive());
      process.stderr.write(
        `STATEMENTS receipt of 41 items ${issued.length} in ${Math.round(performance.now() - startedAt)} ms\n`
      );
      if (process.env.SQL_DUMP) {
        (await import("node:fs")).writeFileSync(`${process.env.SQL_DUMP}.receipt`, JSON.stringify(issued));
      }
    }));
});
