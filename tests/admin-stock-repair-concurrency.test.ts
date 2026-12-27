/**
 * The admin stock repairs beside documents saved at the same moment, on
 * separate connections: a repair never makes a document fail, never overwrites
 * a balance a document created meanwhile, and never waits for stock it will
 * not touch.
 */
import type { PoolClient } from "pg";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";

import { pool } from "../server/db";
import { compareInventoryWithDocuments } from "../server/services/admin/repair/rebuild-inventoryHelpers";
import { applyRebuiltInventory } from "../server/services/inventory/admin-stock-repair/applyRebuiltInventory";
import { repairCorruptedInventory } from "../server/services/inventory/admin-stock-repair/repairCorruptedInventory";
import { resetOrphanedNegativeStock } from "../server/services/inventory/admin-stock-repair/resetOrphanedNegativeStock";
import { cleanupTestData, closeTestServer, seedTestData, type TestContext } from "./setup";

const TEST_PREFIX = "stockrepairrace";
let ctx: TestContext;
let first: number;
let second: number;

const put = (stockItemId: number, balance: [number, number, number], companyId = ctx.companyId) =>
  pool.query(
    `INSERT INTO inventory (company_id, location_id, stock_item_id, quantity, average_rate, total_value)
     VALUES ($1, $2, $3, $4, $5, $6)`,
    [companyId, ctx.locationId, stockItemId, ...balance]
  );

const receive = (client: Pick<PoolClient, "query">, stockItemId: number) =>
  client.query(
    `UPDATE inventory SET quantity = quantity + 5, average_rate = 2, total_value = total_value + 10
      WHERE location_id = $1 AND stock_item_id = $2`,
    [ctx.locationId, stockItemId]
  );

async function balances() {
  const { rows } = await pool.query<{ balance: string }>(
    `SELECT trim_scale(quantity) || ' @ ' || trim_scale(average_rate) || ' = ' || trim_scale(total_value) AS balance
       FROM inventory WHERE stock_item_id = ANY($1) ORDER BY stock_item_id`,
    [[first, second]]
  );
  return rows.map((row) => row.balance);
}

const evidence = async () =>
  (await pool.query(`SELECT 1 FROM inventory_valuation_overrides WHERE stock_item_id = ANY($1)`, [[first, second]]))
    .rowCount;

/** Runs `repair` while a document transaction is open, and lets the document finish once the repair waits for it. */
async function whileSaving<T>(
  start: (client: PoolClient) => Promise<unknown>,
  repair: () => Promise<T>,
  finish: (client: PoolClient) => Promise<unknown> = async () => undefined
) {
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const { rows } = await client.query<{ pid: number }>("SELECT pg_backend_pid() AS pid");
    await start(client);
    let settled = false;
    const repairing = repair().then(
      (value) => ({ value, error: undefined }),
      (error: unknown) => ({ value: undefined, error })
    );
    void repairing.then(() => (settled = true));
    await expect
      .poll(
        async () => {
          const waiting = await pool.query(
            `SELECT 1 FROM pg_stat_activity WHERE datname = current_database() AND $1 = ANY(pg_blocking_pids(pid))`,
            [rows[0].pid]
          );
          return settled || waiting.rowCount === 1;
        },
        { timeout: 10_000 }
      )
      .toBe(true);
    const waited = !settled;
    await finish(client);
    await client.query("COMMIT");
    return { waited, ...(await repairing) };
  } catch (error: unknown) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
}

const clear = async () => {
  await pool.query(`DELETE FROM inventory_valuation_overrides WHERE stock_item_id = ANY($1)`, [[first, second]]);
  await pool.query(`DELETE FROM inventory WHERE stock_item_id = ANY($1)`, [[first, second]]);
  await pool.query(`DELETE FROM sales_items WHERE stock_item_id = ANY($1)`, [[first, second]]);
};

beforeAll(async () => {
  ctx = await seedTestData(TEST_PREFIX);
  await pool.query(`DELETE FROM inventory WHERE company_id = $1`, [ctx.companyId]);
  const { rows } = await pool.query<{ id: number }>(
    `INSERT INTO stock_items (company_id, code, name, uom)
     SELECT $1, $2 || n, $2 || n, 'PCS' FROM generate_series(1, 2) AS n RETURNING id`,
    [ctx.companyId, `${TEST_PREFIX}-`]
  );
  [first, second] = rows.map((row) => row.id).sort((a, b) => a - b);
}, 120_000);

beforeEach(clear);

afterAll(async () => {
  await clear();
  await pool.query(`DELETE FROM stock_items WHERE id = ANY($1)`, [[first, second]]);
  await cleanupTestData(TEST_PREFIX);
  closeTestServer();
}, 60_000);

/** A sale of `stockItemId` at the location, posted on `client`. */
async function sell(client: Pick<PoolClient, "query">, stockItemId: number) {
  const { rows } = await client.query<{ id: number }>(
    `INSERT INTO vouchers (company_id, voucher_number, voucher_type, voucher_date, total_amount, location_id)
     VALUES ($1, $2, 'Sales', '2026-05-01', 0, $3) RETURNING id`,
    [ctx.companyId, `${TEST_PREFIX}-${stockItemId}-${Math.random()}`, ctx.locationId]
  );
  await client.query(
    `INSERT INTO sales_items (voucher_id, stock_item_id, quantity, selling_price, total_sales, cost_price, total_cost, profit)
     VALUES ($1, $2, 1, 5, 5, 3, 3, 2)`,
    [rows[0].id, stockItemId]
  );
}

describe("an admin stock repair beside a document", () => {
  // The balances are created in the opposite order to the one documents lock them in.
  it.each([
    ["value repair", [0, 2, 0], () => repairCorruptedInventory(ctx.companyId), { rows: [], failed: [] }],
    ["negative reset", [-1, 2, -2], () => resetOrphanedNegativeStock(ctx.companyId), { cleaned: [], failed: [] }],
  ] as const)("%s lets the document save and leaves what it put right", async (_name, start, repair, reply) => {
    await put(second, [...start]);
    await put(first, [...start]);
    const outcome = await whileSaving<unknown>(
      (client) => receive(client, first),
      repair,
      (client) => receive(client, second)
    );
    expect(outcome).toMatchObject({ waited: true, error: undefined, value: reply });
    const received = start[0] === 0 ? "5 @ 2 = 10" : "4 @ 2 = 8";
    expect(await balances()).toEqual([received, received]);
    expect(await evidence()).toBe(0);
  });

  const rebuild = async () => {
    const { discrepancies } = await compareInventoryWithDocuments(ctx.companyId);
    return applyRebuiltInventory(ctx.companyId, discrepancies);
  };
  const refused = { statusCode: 409, code: "INVENTORY_BALANCE_CHANGED" };

  it("rebuild lets the document save and then refuses, changing nothing", async () => {
    await put(second, [1, 2, 2]);
    await put(first, [1, 2, 2]);
    const outcome = await whileSaving(
      (client) => receive(client, first),
      rebuild,
      (client) => receive(client, second)
    );
    expect(outcome).toMatchObject({ waited: true, error: refused });
    expect(await balances()).toEqual(["6 @ 2 = 12", "6 @ 2 = 12"]);
    expect(await evidence()).toBe(0);
  });

  it("rebuild undoes the balances it had written when a later one changed", async () => {
    await put(first, [9, 9, 81]);
    await put(second, [1, 2, 2]);
    const outcome = await whileSaving((client) => receive(client, second), rebuild);
    expect(outcome).toMatchObject({ waited: true, error: refused });
    expect(await balances()).toEqual(["9 @ 9 = 81", "6 @ 2 = 12"]);
    expect(await evidence()).toBe(0);
  });

  it.each([
    ["changed", (client: PoolClient) => receive(client, first), ["6 @ 2 = 12"]],
    [
      "created",
      (client: PoolClient) =>
        client.query(
          `INSERT INTO inventory (company_id, location_id, stock_item_id, quantity, average_rate, total_value)
           VALUES ($1, $2, $3, 5, 10, 50)`,
          [ctx.companyId, ctx.locationId, second]
        ),
      ["1 @ 2 = 2", "5 @ 10 = 50"],
    ],
    ["removed", (client: PoolClient) => client.query(`DELETE FROM inventory WHERE stock_item_id = $1`, [first]), []],
  ] as const)("rebuild refuses when a balance was %s while the documents were read", async (_how, change, left) => {
    await put(first, [1, 2, 2]);
    // The lock holds the rebuild at its first document read until the change is saved.
    const { value } = await whileSaving(
      (client) => client.query("LOCK TABLE container_offloads IN ACCESS EXCLUSIVE MODE"),
      () => compareInventoryWithDocuments(ctx.companyId),
      change
    );
    // Both items are expected to hold 7, so each is a difference whichever way it changed.
    const differences = rebuiltTo21().map((expected) => ({
      ...expected,
      read: value?.discrepancies.find((found) => found.stockItemId === expected.stockItemId)?.read,
    }));
    await expect(applyRebuiltInventory(ctx.companyId, differences)).rejects.toMatchObject(refused);
    expect(await balances()).toEqual(left);
    expect(await evidence()).toBe(0);
  });

  it("rebuild refuses, changing nothing, when a document created the balance meanwhile", async () => {
    await put(first, [9, 9, 81]);
    const [one, two] = rebuiltTo21();
    const outcome = await whileSaving(
      (client) =>
        client.query(
          `INSERT INTO inventory (company_id, location_id, stock_item_id, quantity, average_rate, total_value)
           VALUES ($1, $2, $3, 5, 10, 50)`,
          [ctx.companyId, ctx.locationId, second]
        ),
      () =>
        applyRebuiltInventory(ctx.companyId, [
          { ...one, read: { quantity: "9.000", averageRate: "9.0000000", totalValue: "81.00" } },
          two,
        ])
    );
    expect(outcome.error).toMatchObject(refused);
    expect(await balances()).toEqual(["9 @ 9 = 81", "5 @ 10 = 50"]);
    expect(await evidence()).toBe(0);
  });

  it("rebuild with nothing saved meanwhile corrects the balances", async () => {
    await put(first, [9, 9, 81]);
    expect(await rebuild()).toEqual({ applied: 1, failed: [] });
    expect(await balances()).toEqual(["0 @ 0 = 0"]);
    expect(await evidence()).toBe(1);
  });

  it("rebuild never overwrites another company's balance at the same place", async () => {
    const { rows } = await pool.query<{ id: number }>(
      `INSERT INTO companies (code, name) VALUES ($1::varchar, $1::text) RETURNING id`,
      [`${TEST_PREFIX}other`]
    );
    try {
      await put(second, [5, 10, 50], rows[0].id);
      await expect(applyRebuiltInventory(ctx.companyId, rebuiltTo21())).rejects.toMatchObject(refused);
      expect(await balances()).toEqual(["5 @ 10 = 50"]);
    } finally {
      await clear();
      await pool.query(`DELETE FROM companies WHERE id = $1`, [rows[0].id]);
    }
  });

  it("negative reset does not wait for stock a sale explains, and resets the rest", async () => {
    await put(first, [-1, 2, -2]);
    await put(second, [-3, 2, -6]);
    await sell(pool, first);
    const outcome = await whileSaving(
      (client) => receive(client, first),
      () => resetOrphanedNegativeStock(ctx.companyId)
    );
    expect(outcome).toMatchObject({ waited: false, value: { negativeInventoryFound: 2, failed: [] } });
    expect(outcome.value?.cleaned).toHaveLength(1);
    expect(await balances()).toEqual(["4 @ 2 = 8", "0 @ 2 = 0"]);
  });

  it("negative reset leaves stock a sale explained while it waited", async () => {
    await put(first, [-1, 2, -2]);
    const outcome = await whileSaving(
      async (client) => {
        await client.query(
          `UPDATE inventory SET quantity = quantity - 1, total_value = total_value - 2 WHERE stock_item_id = $1`,
          [first]
        );
        await sell(client, first);
      },
      () => resetOrphanedNegativeStock(ctx.companyId)
    );
    expect(outcome).toMatchObject({ waited: true, value: { cleaned: [], failed: [] } });
    expect(await balances()).toEqual(["-2 @ 2 = -4"]);
  });
});

/** Both items rebuilt to 7 worth 21, from no balance. */
function rebuiltTo21() {
  return [first, second].map((stockItemId) => ({
    locationId: ctx.locationId,
    stockItemId,
    read: undefined as { quantity: string; averageRate: string; totalValue: string } | undefined,
    expectedQty: "7",
    expectedValue: "21",
  }));
}
