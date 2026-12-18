/**
 * Two cashiers selling the last unit at the same time (POST /api/pos/sales)
 * against PostgreSQL.
 *
 * validateInventoryAvailability (server/services/pos/buildSaleItems.ts) is only
 * a best-effort pre-check: both racing sales pass it while the shelf still
 * shows stock. The authoritative check runs inside the sale transaction under
 * the inventory row lock. These tests race real HTTP sales with distinct
 * clientSaleIds (two real sales, not a retry) and prove that, with negative
 * selling off:
 *
 *   - exactly one sale of the last unit succeeds, the other is refused for stock;
 *   - stock ends at exactly zero, never negative, with no negative-stock layer;
 *   - only the winner posts a Sales voucher, a sales line and a canonical
 *     stock movement;
 *   - with N units on the shelf and more than N single-unit sales racing,
 *     exactly N succeed.
 */
import { randomUUID } from "node:crypto";

import request from "supertest";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { pool } from "../server/db";
import { cleanupTestData, closeTestServer, seedTestData, type TestContext } from "./setup";
import { defined } from "@shared/defined";

const TEST_PREFIX = "conclastunit";
// A POS sale is dated by the till's X-Client-Date, which a write trusts only
// within a day of the server date (audit S-08): sell "today".
const SALE_DATE = new Date().toISOString().slice(0, 10);
let ctx: TestContext;
let agent: ReturnType<typeof request.agent>;

async function setInventory(quantity: number, averageRate: number): Promise<void> {
  await pool.query(`DELETE FROM inventory_negative_layers WHERE location_id = $1 AND stock_item_id = $2`, [
    ctx.locationId,
    ctx.stockItemIds[0],
  ]);
  await pool.query(
    `INSERT INTO inventory (company_id, location_id, stock_item_id, quantity, average_rate, total_value)
     VALUES ($1, $2, $3, $4, $5, $6)
     ON CONFLICT (location_id, stock_item_id)
     DO UPDATE SET quantity = EXCLUDED.quantity,
                   average_rate = EXCLUDED.average_rate,
                   total_value = EXCLUDED.total_value`,
    [ctx.companyId, ctx.locationId, ctx.stockItemIds[0], quantity, averageRate, quantity * averageRate]
  );
}

async function onHand(): Promise<{ quantity: number; totalValue: number }> {
  const { rows } = await pool.query(
    `SELECT quantity::float8 AS quantity, total_value::float8 AS total_value
       FROM inventory WHERE company_id = $1 AND location_id = $2 AND stock_item_id = $3`,
    [ctx.companyId, ctx.locationId, ctx.stockItemIds[0]]
  );
  return { quantity: Number(rows[0].quantity), totalValue: Number(rows[0].total_value) };
}

async function negativeLayers(): Promise<number> {
  const { rows } = await pool.query(
    `SELECT COUNT(*)::int AS n FROM inventory_negative_layers WHERE location_id = $1 AND stock_item_id = $2`,
    [ctx.locationId, ctx.stockItemIds[0]]
  );
  return rows[0].n;
}

/** Live Sales vouchers, sales lines and canonical POS issues for the item. */
async function postedSales(): Promise<{ vouchers: number; lines: number; movements: number; quantity: number }> {
  const vouchers = await pool.query(
    `SELECT COUNT(*)::int AS n FROM vouchers
      WHERE company_id = $1 AND voucher_type = 'Sales' AND deleted_at IS NULL`,
    [ctx.companyId]
  );
  const lines = await pool.query(
    `SELECT COUNT(*)::int AS n, COALESCE(SUM(si.quantity), 0)::float8 AS quantity
       FROM sales_items si JOIN vouchers v ON v.id = si.voucher_id
      WHERE v.company_id = $1 AND v.deleted_at IS NULL AND si.stock_item_id = $2`,
    [ctx.companyId, ctx.stockItemIds[0]]
  );
  const movements = await pool.query(
    `SELECT COUNT(*)::int AS n FROM canonical_stock_movements
      WHERE company_id = $1 AND source_type = 'pos-sale' AND stock_item_id = $2`,
    [ctx.companyId, ctx.stockItemIds[0]]
  );
  return {
    vouchers: vouchers.rows[0].n,
    lines: lines.rows[0].n,
    movements: movements.rows[0].n,
    quantity: Number(lines.rows[0].quantity),
  };
}

function sale(label: string, quantity = 1) {
  return agent
    .post("/api/pos/sales")
    .set("x-client-date", SALE_DATE)
    .send({
      locationId: ctx.locationId,
      items: [{ stockItemId: ctx.stockItemIds[0], quantity, rate: 20 }],
      paymentAccountType: "ledger",
      paymentAccountId: ctx.cashAccountId,
      voucherDate: SALE_DATE,
      notes: `${TEST_PREFIX} ${label}`,
      clientSaleId: randomUUID(),
    });
}

async function purgeSales(): Promise<void> {
  await pool.query(`DELETE FROM canonical_stock_movements WHERE company_id = $1 AND source_type = 'pos-sale'`, [
    ctx.companyId,
  ]);
}

beforeAll(async () => {
  ctx = await seedTestData(TEST_PREFIX);
  agent = request.agent(ctx.app);
  expect(
    (await agent.post("/api/auth/login").send({ username: `${TEST_PREFIX}_testuser`, password: "testpassword123" }))
      .status
  ).toBe(200);
  await pool.query(
    `UPDATE user_company_roles
        SET role = 'POS', assigned_location_id = $1, cash_account_id = $2, can_sell_negative_stock = false
      WHERE user_id = $3 AND company_id = $4`,
    [ctx.locationId, ctx.cashAccountId, ctx.userId, ctx.companyId]
  );
  await pool.query(
    `INSERT INTO user_locations (user_id, company_id, location_id) VALUES ($1, $2, $3) ON CONFLICT DO NOTHING`,
    [ctx.userId, ctx.companyId, ctx.locationId]
  );
  await pool.query(
    `INSERT INTO user_location_cash_accounts (user_id, company_id, location_id, cash_account_id, pos_station)
     VALUES ($1, $2, $3, $4, 1)
     ON CONFLICT (user_id, company_id, location_id)
     DO UPDATE SET cash_account_id = EXCLUDED.cash_account_id, pos_station = EXCLUDED.pos_station`,
    [ctx.userId, ctx.companyId, ctx.locationId, ctx.cashAccountId]
  );
  expect((await agent.post("/api/auth/set-company").send({ companyId: ctx.companyId })).status).toBe(200);
}, 120_000);

afterAll(async () => {
  await purgeSales();
  await pool.query(`DELETE FROM user_location_cash_accounts WHERE company_id = $1`, [ctx.companyId]);
  await pool.query(`DELETE FROM inventory_negative_layers WHERE location_id IN ($1, $2)`, [
    ctx.locationId,
    ctx.location2Id,
  ]);
  await cleanupTestData(TEST_PREFIX);
  closeTestServer();
}, 60_000);

describe("POS: two sales of the last unit", () => {
  it("sells the last unit exactly once when two cashiers ring it up together", async () => {
    await setInventory(1, 8);
    const before = await postedSales();

    const responses = await Promise.all([sale("till-1"), sale("till-2")]);
    expect(responses.map((response) => response.status).sort()).toEqual([200, 400]);
    const refused = defined(
      responses.find((response) => response.status === 400),
      "responses entry with status === 400"
    );
    expect(refused.body.message).toMatch(/stock/i);

    expect(await onHand()).toEqual({ quantity: 0, totalValue: 0 });
    expect(await negativeLayers()).toBe(0);
    const after = await postedSales();
    expect(after.vouchers - before.vouchers).toBe(1);
    expect(after.lines - before.lines).toBe(1);
    expect(after.movements - before.movements).toBe(1);
    expect(after.quantity - before.quantity).toBe(1);
  }, 60_000);

  it("sells exactly the units on the shelf when more single-unit sales race than there is stock", async () => {
    await setInventory(3, 8);
    const before = await postedSales();

    const responses = await Promise.all(Array.from({ length: 8 }, (_, i) => sale(`rush-${i}`)));
    const statuses = responses.map((response) => response.status);
    expect(statuses.filter((status) => status === 200)).toHaveLength(3);
    expect(statuses.filter((status) => status === 400)).toHaveLength(5);

    expect(await onHand()).toEqual({ quantity: 0, totalValue: 0 });
    expect(await negativeLayers()).toBe(0);
    const after = await postedSales();
    expect(after.vouchers - before.vouchers).toBe(3);
    expect(after.movements - before.movements).toBe(3);
    expect(after.quantity - before.quantity).toBe(3);
  }, 60_000);

  it("refuses a two-unit sale racing a one-unit sale for the last two units without overselling", async () => {
    await setInventory(2, 8);
    const before = await postedSales();

    const [both, one] = await Promise.all([sale("pair", 2), sale("single", 1)]);
    // Either order is valid; together they never take more than the shelf holds.
    const sold = (both.status === 200 ? 2 : 0) + (one.status === 200 ? 1 : 0);
    expect(sold).toBeGreaterThan(0);
    expect(sold).toBeLessThanOrEqual(2);
    for (const response of [both, one]) expect([200, 400]).toContain(response.status);

    expect((await onHand()).quantity).toBe(2 - sold);
    expect(await negativeLayers()).toBe(0);
    const after = await postedSales();
    expect(after.quantity - before.quantity).toBe(sold);
  }, 60_000);
});
