/**
 * Concurrent bulk imports into the same proforma (V5) loading must add a bale
 * once. V5 bales stay IN_STOCK while loading, so the only thing stopping a
 * second insert is the membership check made under the order row lock.
 *
 * This suite commits real rows (concurrency cannot be shown inside one
 * rolled-back transaction) and removes them afterwards.
 */
import request from "supertest";
import { describe, it, expect, beforeAll, afterAll } from "vitest";

import { pool } from "../server/db";
import { seedTestData, cleanupTestData, closeTestServer, type TestContext } from "./setup";

const TEST_PREFIX = "fbaleconc";

let ctx: TestContext;
let agent: ReturnType<typeof request.agent>;
let customerId: number;
let proformaId: number;
const orderIds: number[] = [];
const baleIds: number[] = [];
let seq = 0;

beforeAll(async () => {
  ctx = await seedTestData(TEST_PREFIX);
  await pool.query(`UPDATE companies SET company_type = 'factory' WHERE id = $1`, [ctx.companyId]);
  agent = request.agent(ctx.app);
  const login = await agent.post("/api/auth/login").send({
    username: `${TEST_PREFIX}_testuser`,
    password: "testpassword123",
  });
  if (login.status !== 200) throw new Error(`Login failed: ${login.status}`);
  await agent.post("/api/auth/set-company").send({ companyId: ctx.companyId });

  customerId = (
    await pool.query<{ id: number }>(
      `INSERT INTO customers (company_id, code, legal_name) VALUES ($1, $2, 'Concurrency Customer') RETURNING id`,
      [ctx.companyId, `${TEST_PREFIX}C`]
    )
  ).rows[0].id;
  proformaId = (
    await pool.query<{ id: number }>(
      `INSERT INTO customer_proformas (company_id, customer_id, name, is_active) VALUES ($1, $2, 'PF', true) RETURNING id`,
      [ctx.companyId, customerId]
    )
  ).rows[0].id;
  await pool.query(
    `INSERT INTO customer_proforma_lines (proforma_id, article_code, product_name, quantity, price_per_bale, pricing_mode)
     VALUES ($1, 'ART-A', 'ART-A', 100, '10', 'per_bale')`,
    [proformaId]
  );
}, 120000);

afterAll(async () => {
  if (orderIds.length) {
    await pool.query(`DELETE FROM customer_order_bales WHERE order_id = ANY($1::int[])`, [orderIds]);
    await pool.query(`DELETE FROM customer_orders WHERE id = ANY($1::int[])`, [orderIds]);
  }
  if (baleIds.length) await pool.query(`DELETE FROM factory_bales WHERE id = ANY($1::int[])`, [baleIds]);
  await pool.query(`DELETE FROM customer_proforma_lines WHERE proforma_id = $1`, [proformaId]);
  await pool.query(`DELETE FROM customer_proformas WHERE id = $1`, [proformaId]);
  await pool.query(`DELETE FROM customers WHERE id = $1`, [customerId]);
  await cleanupTestData(TEST_PREFIX);
  closeTestServer();
}, 60000);

async function newOrder() {
  const id = (
    await pool.query<{ id: number }>(
      `INSERT INTO customer_orders (company_id, customer_id, order_date, status, proforma_id_used, location_id)
       VALUES ($1, $2, '2026-06-01', 'LOADING', $3, $4) RETURNING id`,
      [ctx.companyId, customerId, proformaId, ctx.locationId]
    )
  ).rows[0].id;
  orderIds.push(id);
  return id;
}

async function newBale() {
  const reference = `${TEST_PREFIX}R${++seq}`;
  const id = (
    await pool.query<{ id: number }>(
      `INSERT INTO factory_bales (company_id, bale_code, reference_number, article_code, product_name, weight_kg, status, erp_location_id)
       VALUES ($1, $2, $3, 'ART-A', 'Bale', '20', 'IN_STOCK', $4) RETURNING id`,
      [ctx.companyId, `${reference}-CODE`, reference, ctx.locationId]
    )
  ).rows[0].id;
  baleIds.push(id);
  return { id, reference };
}

async function rowsFor(orderId: number, baleId: number) {
  const result = await pool.query(`SELECT 1 FROM customer_order_bales WHERE order_id = $1 AND bale_id = $2`, [
    orderId,
    baleId,
  ]);
  return result.rowCount;
}

const url = (orderId: number) => `/api/factory/customer-orders/${orderId}/bales/bulk-import`;

describe("concurrent bulk imports into one V5 loading", () => {
  it("adds a bale once when the same reference is imported in parallel", async () => {
    const orderId = await newOrder();
    const bale = await newBale();

    const responses = await Promise.all(
      Array.from({ length: 4 }, () =>
        agent.post(url(orderId)).send({ locationId: ctx.locationId, refNumbers: [bale.reference] })
      )
    );
    for (const response of responses) expect(response.status, response.text).toBe(200);

    expect(await rowsFor(orderId, bale.id)).toBe(1);
    expect(responses.reduce((sum, response) => sum + Number(response.body.added), 0)).toBe(1);
  });

  it("adds a bale once when imported by article quantity in parallel", async () => {
    const orderId = await newOrder();
    const bale = await newBale();

    const responses = await Promise.all(
      Array.from({ length: 4 }, () =>
        agent.post(url(orderId)).send({ locationId: ctx.locationId, items: [{ articleCode: "ART-A", qty: 1 }] })
      )
    );
    for (const response of responses) expect(response.status, response.text).toBe(200);

    expect(await rowsFor(orderId, bale.id)).toBe(1);
  });
});
