/**
 * Sales over the same items saved at the same moment on separate connections:
 * the rows are locked in one order whatever order the lines name them in, so
 * none deadlocks, and each is costed on what the one before it committed,
 * including for an item whose stock row the sales race to create.
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { db, pool } from "../server/db";
import { openInventoryBatchTx } from "../server/services/inventory/stock-batch/openInventoryBatch";
import { cleanupTestData, closeTestServer, seedTestData, type TestContext } from "./setup";

const TEST_PREFIX = "invbatchrace";
const SALES = 8;
let ctx: TestContext;
let items: number[];

beforeAll(async () => {
  ctx = await seedTestData(TEST_PREFIX);
  const { rows } = await pool.query<{ id: number }>(
    `INSERT INTO stock_items (company_id, code, name, uom)
     SELECT $1, $2 || n, $2 || n, 'PCS' FROM generate_series(1, 5) AS n RETURNING id`,
    [ctx.companyId, `${TEST_PREFIX}-`]
  );
  items = rows.map((row) => row.id);
  await pool.query(
    `INSERT INTO inventory (company_id, location_id, stock_item_id, quantity, average_rate, total_value)
     SELECT $1, $2, id, 100, 2, 200 FROM unnest($3::int[]) AS id`,
    [ctx.companyId, ctx.locationId, items.slice(0, 3)]
  );
}, 120_000);

afterAll(async () => {
  await pool.query(`DELETE FROM inventory_negative_layers WHERE stock_item_id = ANY($1)`, [items]);
  await pool.query(`DELETE FROM inventory WHERE stock_item_id = ANY($1)`, [items]);
  await pool.query(`DELETE FROM stock_items WHERE id = ANY($1)`, [items]);
  await cleanupTestData(TEST_PREFIX);
  closeTestServer();
}, 60_000);

async function sell(order: number[]) {
  await db.transaction(async (tx) => {
    const batch = await openInventoryBatchTx(tx, {
      companyId: ctx.companyId,
      keys: order.map((stockItemId) => ({ locationId: ctx.locationId, stockItemId })),
      createMissing: true,
    });
    for (const stockItemId of order) {
      batch.adjust({ locationId: ctx.locationId, stockItemId, deltaQty: -2, incomingRate: 3 });
    }
    await batch.flush();
  });
}

describe("inventory batches at the same moment", () => {
  it("neither deadlock nor lose a movement when they name the items in opposite orders", async () => {
    const reversed = [...items].reverse();
    await Promise.all(Array.from({ length: SALES }, (_, sale) => sell(sale % 2 ? items : reversed)));

    const { rows } = await pool.query(
      `SELECT i.quantity::float8 AS quantity, i.total_value::float8 AS value,
              (SELECT COALESCE(SUM(qty), 0)::float8 FROM inventory_negative_layers l WHERE l.stock_item_id = i.stock_item_id) AS short
         FROM inventory i WHERE i.stock_item_id = ANY($1) ORDER BY i.stock_item_id`,
      [items]
    );
    const stocked = { quantity: 100 - 2 * SALES, value: 200 - 4 * SALES, short: 0 };
    const opened = { quantity: -2 * SALES, value: -6 * SALES, short: 2 * SALES };
    expect(rows).toEqual([stocked, stocked, stocked, opened, opened]);
  });
});
