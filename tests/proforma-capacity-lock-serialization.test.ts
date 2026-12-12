/**
 * Every writer that changes how much of a proforma is consumed takes the
 * proforma's capacity lock (pg_advisory_xact_lock(company, proforma)) before it
 * locks or changes any order or bale row, so two scanners, imports or loading
 * creations can never both read the last remaining slot. Observed directly: a
 * second connection holds the proforma's lock, the request is sent over HTTP,
 * and it must wait without having locked the order or the bale; once the lock
 * is released it completes. Uses committed rows (concurrency needs two
 * connections) and removes them afterwards.
 */
import request from "supertest";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { pool } from "../server/db";
import { cleanupTestData, closeTestServer, seedTestData, type TestContext } from "./setup";

const PREFIX = "pclock";
let ctx: TestContext;
let agent: ReturnType<typeof request.agent>;
let customerId = 0;
let seq = 0;

/** The id of the single row an INSERT ... RETURNING id produced. */
const idOf = (result: { rows: Array<{ id: number }> }) => Number(result.rows[0].id);

async function proforma() {
  const id = idOf(
    await pool.query<{ id: number }>(
      `INSERT INTO customer_proformas (company_id, customer_id, name, is_active) VALUES ($1, $2, $3, true) RETURNING id`,
      [ctx.companyId, customerId, `${PREFIX}-PF-${++seq}`]
    )
  );
  await pool.query(
    `INSERT INTO customer_proforma_lines (proforma_id, article_code, product_name, quantity, price_per_bale)
     VALUES ($1, 'PCL-A', 'Rags', 10, 10)`,
    [id]
  );
  return id;
}

async function loading(proformaId: number | null, status = "LOADING") {
  return idOf(
    await pool.query<{ id: number }>(
      `INSERT INTO customer_orders (company_id, customer_id, order_date, status, proforma_id_used, location_id)
     VALUES ($1, $2, '2026-06-01', $3, $4, $5) RETURNING id`,
      [ctx.companyId, customerId, status, proformaId, ctx.locationId]
    )
  );
}

async function bale() {
  const reference = `${PREFIX}-B-${++seq}`;
  const id = idOf(
    await pool.query<{ id: number }>(
      `INSERT INTO factory_bales (company_id, bale_code, reference_number, article_code, product_name, weight_kg,
       status, erp_location_id)
     VALUES ($1, $2, $2, 'PCL-A', 'Rags', 20, 'IN_STOCK', $3) RETURNING id`,
      [ctx.companyId, reference, ctx.locationId]
    )
  );
  return { id, reference };
}

/** True when another transaction can lock the row right now (nothing holds it). */
type LockedTable = "customer_orders" | "factory_bales" | "customer_dispatch_batches";

async function rowIsFree(table: LockedTable, id: number) {
  const probe = await pool.connect();
  try {
    await probe.query("BEGIN");
    await probe.query(`SET LOCAL lock_timeout = '200ms'`);
    const sql = {
      customer_orders: `SELECT 1 FROM customer_orders WHERE id = $1 FOR UPDATE NOWAIT`,
      factory_bales: `SELECT 1 FROM factory_bales WHERE id = $1 FOR UPDATE NOWAIT`,
      customer_dispatch_batches: `SELECT 1 FROM customer_dispatch_batches WHERE id = $1 FOR UPDATE NOWAIT`,
    }[table];
    await probe.query(sql, [id]);
    return true;
  } catch {
    return false;
  } finally {
    await probe.query("ROLLBACK").catch(() => undefined);
    probe.release();
  }
}

/**
 * Send `send()` while the proforma's capacity lock is held elsewhere: it must
 * still be waiting, with `rows` unlocked, until the lock is released.
 */
async function waitsForCapacityLock(
  proformaId: number,
  send: () => Promise<request.Response>,
  rows: Array<[LockedTable, number]> = []
) {
  const holder = await pool.connect();
  await holder.query("BEGIN");
  await holder.query("SELECT pg_advisory_xact_lock($1::integer, $2::integer)", [ctx.companyId, proformaId]);
  let settled: request.Response | null = null;
  const pending = send().then((res) => {
    settled = res;
    return res;
  });
  try {
    await new Promise((resolve) => setTimeout(resolve, 400));
    const early = settled as request.Response | null;
    expect(
      early && `${early.status} ${early.text}`,
      "request finished while the proforma capacity lock was held"
    ).toBeNull();
    for (const [table, id] of rows) {
      expect(await rowIsFree(table, id), `${table} ${id} was locked before the capacity lock`).toBe(true);
    }
  } finally {
    await holder.query("ROLLBACK");
    holder.release();
  }
  return pending;
}

beforeAll(async () => {
  ctx = await seedTestData(PREFIX);
  await pool.query(`UPDATE companies SET company_type = 'factory' WHERE id = $1`, [ctx.companyId]);
  agent = request.agent(ctx.app);
  const login = await agent
    .post("/api/auth/login")
    .send({ username: `${PREFIX}_testuser`, password: "testpassword123" });
  if (login.status !== 200) throw new Error(`Login failed: ${login.status} ${login.text}`);
  await agent.post("/api/auth/set-company").send({ companyId: ctx.companyId });
  customerId = idOf(
    await pool.query<{ id: number }>(
      `INSERT INTO customers (company_id, code, legal_name) VALUES ($1, $2::varchar, $2::text) RETURNING id`,
      [ctx.companyId, `${PREFIX}-CUST`]
    )
  );
}, 120_000);

afterAll(async () => {
  const company = [ctx.companyId];
  await pool.query(`DELETE FROM customer_dispatch_bale_scans WHERE company_id = $1`, company);
  await pool.query(`DELETE FROM customer_dispatch_truck_rides WHERE company_id = $1`, company);
  await pool.query(`DELETE FROM customer_balances WHERE company_id = $1`, company);
  await pool.query(
    `DELETE FROM customer_order_lines WHERE order_id IN (SELECT id FROM customer_orders WHERE company_id = $1)`,
    company
  );
  await pool.query(
    `DELETE FROM customer_order_bales WHERE order_id IN (SELECT id FROM customer_orders WHERE company_id = $1)`,
    company
  );
  await pool.query(`DELETE FROM customer_order_expected_lines WHERE company_id = $1`, company);
  await pool.query(
    `DELETE FROM customer_order_bale_removals WHERE order_id IN (SELECT id FROM customer_orders WHERE company_id = $1)`,
    company
  );
  await pool.query(`DELETE FROM factory_daybook_entries WHERE company_id = $1`, company);
  await pool.query(`DELETE FROM proforma_stock_reservations WHERE company_id = $1`, company);
  await pool.query(`DELETE FROM customer_price_lists WHERE company_id = $1`, company);
  await pool.query(`DELETE FROM customer_orders WHERE company_id = $1`, company);
  await pool.query(`DELETE FROM customer_dispatch_batches WHERE company_id = $1`, company);
  await pool.query(`DELETE FROM factory_bales WHERE company_id = $1`, company);
  await pool.query(
    `DELETE FROM customer_proforma_lines WHERE proforma_id IN (SELECT id FROM customer_proformas WHERE company_id = $1)`,
    company
  );
  await pool.query(`DELETE FROM customer_proformas WHERE company_id = $1`, company);
  await cleanupTestData(PREFIX);
  closeTestServer();
}, 120_000);

describe("proforma capacity lock serialization", () => {
  it("a manual scan waits for the proforma lock before locking the order or the bale", async () => {
    const pf = await proforma();
    const orderId = await loading(pf);
    const scanned = await bale();
    const res = await waitsForCapacityLock(
      pf,
      () =>
        agent
          .post(`/api/factory/customer-orders/${orderId}/bales`)
          .send({ scanCode: scanned.reference, locationId: ctx.locationId }),
      [
        ["customer_orders", orderId],
        ["factory_bales", scanned.id],
      ]
    );
    expect(res.status, res.text).toBe(200);
  });

  it("both bulk-import modes wait for the proforma lock before locking the order", async () => {
    const pf = await proforma();
    const byReference = await loading(pf);
    const refs = [await bale(), await bale()].map((b) => b.reference);
    const res = await waitsForCapacityLock(
      pf,
      () =>
        agent
          .post(`/api/factory/customer-orders/${byReference}/bales/bulk-import`)
          .send({ locationId: ctx.locationId, refNumbers: refs }),
      [["customer_orders", byReference]]
    );
    expect(res.body.added, res.text).toBe(2);

    const byArticle = await loading(pf);
    await bale();
    const items = await waitsForCapacityLock(
      pf,
      () =>
        agent
          .post(`/api/factory/customer-orders/${byArticle}/bales/bulk-import`)
          .send({ locationId: ctx.locationId, items: [{ articleCode: "PCL-A", qty: 1 }] }),
      [["customer_orders", byArticle]]
    );
    expect(items.body.added, items.text).toBe(1);
  });

  it("creating a loading or order on a proforma waits for its lock", async () => {
    const pf = await proforma();
    const direct = await waitsForCapacityLock(pf, () =>
      agent
        .post("/api/factory/customer-orders-loading")
        .send({ customerId, proformaIdUsed: pf, locationId: ctx.locationId })
    );
    expect(direct.status, direct.text).toBeLessThan(300);

    const generic = await waitsForCapacityLock(pf, () =>
      agent.post("/api/factory/customer-orders").send({ customerId, proformaIdUsed: pf, orderDate: "2026-06-02" })
    );
    expect(generic.status, generic.text).toBeLessThan(300);

    const fromProforma = await waitsForCapacityLock(pf, () =>
      agent.post(`/api/factory/customer-proformas/${pf}/create-loading`).send({ locationId: ctx.locationId })
    );
    expect(fromProforma.status, fromProforma.text).toBeLessThan(500);
  });

  it("linking a proforma, cancelling a loading and validating it wait for the proforma lock", async () => {
    const pf = await proforma();
    const unlinked = await loading(null);
    const link = await waitsForCapacityLock(
      pf,
      () => agent.patch(`/api/factory/customer-orders/${unlinked}/link-proforma`).send({ proformaId: pf }),
      [["customer_orders", unlinked]]
    );
    expect(link.status, link.text).toBe(200);

    const toCancel = await loading(pf);
    const cancel = await waitsForCapacityLock(
      pf,
      () => agent.post(`/api/factory/customer-orders/${toCancel}/cancel`).send({}),
      [["customer_orders", toCancel]]
    );
    expect(cancel.status, cancel.text).toBe(200);

    const toValidate = await loading(pf);
    const loaded = await bale();
    await pool.query(
      `INSERT INTO customer_order_bales (order_id, bale_id, bale_reference, location_id, weight, price_used, article_code)
       VALUES ($1, $2, $3, $4, 20, 10, 'PCL-A')`,
      [toValidate, loaded.id, loaded.reference, ctx.locationId]
    );
    const validated = await waitsForCapacityLock(
      pf,
      () => agent.post(`/api/factory/customer-orders/${toValidate}/finalize-loading`).send({ txDate: "2026-06-03" }),
      [["customer_orders", toValidate]]
    );
    expect(validated.status, validated.text).toBe(200);
  });

  it("exchanging or recovering bales, restoring a cancelled container and adding V5 containers wait for the lock", async () => {
    const pf = await proforma();
    const attach = async (orderId: number) => {
      const loaded = await bale();
      return idOf(
        await pool.query<{ id: number }>(
          `INSERT INTO customer_order_bales (order_id, bale_id, bale_reference, location_id, weight, price_used, article_code)
         VALUES ($1, $2, $3, $4, 20, 10, 'PCL-A') RETURNING id`,
          [orderId, loaded.id, loaded.reference, ctx.locationId]
        )
      );
    };

    const verified = await loading(pf, "VERIFIED");
    const orderBaleId = await attach(verified);
    const replacement = await bale();
    const exchange = await waitsForCapacityLock(
      pf,
      () =>
        agent
          .post(`/api/factory/customer-orders/${verified}/bales/exchange`)
          .send({ orderBaleId, newBaleReference: replacement.reference }),
      [["factory_bales", replacement.id]]
    );
    expect(exchange.status, exchange.text).toBeLessThan(500);

    const pending = await loading(pf, "PENDING_VERIFICATION");
    const lost = await bale();
    const recover = await waitsForCapacityLock(
      pf,
      () =>
        agent.post(`/api/factory/customer-orders/${pending}/recover-bales`).send({ baleReferences: [lost.reference] }),
      [
        ["customer_orders", pending],
        ["factory_bales", lost.id],
      ]
    );
    expect(recover.status, recover.text).toBeLessThan(500);

    const cancelled = await loading(pf, "CANCELLED");
    const restore = await waitsForCapacityLock(
      pf,
      () => agent.post(`/api/factory/v5/containers/${cancelled}/restore`).send({}),
      [["customer_orders", cancelled]]
    );
    expect(restore.status, restore.text).toBeLessThan(500);

    const added = await waitsForCapacityLock(pf, () =>
      agent.post(`/api/factory/v5/proforma/${pf}/add-containers`).send({ containerNames: [`${PREFIX}-CONT-${++seq}`] })
    );
    expect(added.status, added.text).toBeLessThan(500);
  });

  it("invoicing a dispatch batch waits for the proforma lock before locking the batch", async () => {
    const pf = await proforma();
    const batchId = idOf(
      await pool.query<{ id: number }>(
        `INSERT INTO customer_dispatch_batches (company_id, customer_id, batch_number, batch_date, currency, proforma_id)
       VALUES ($1, $2, $3, '2026-06-04', 'USD', $4) RETURNING id`,
        [ctx.companyId, customerId, `${PREFIX}-DB-${++seq}`, pf]
      )
    );
    const rideId = idOf(
      await pool.query<{ id: number }>(
        `INSERT INTO customer_dispatch_truck_rides (company_id, batch_id, ride_number, status)
       VALUES ($1, $2, 1, 'DISPATCHED') RETURNING id`,
        [ctx.companyId, batchId]
      )
    );
    const shipped = await bale();
    await pool.query(
      `INSERT INTO customer_dispatch_bale_scans (company_id, batch_id, truck_ride_id, bale_id, bale_reference, article_code,
         product_name, weight_kg, price_used, amount)
       VALUES ($1, $2, $3, $4, $5, 'PCL-A', 'Rags', 20, 10, 10)`,
      [ctx.companyId, batchId, rideId, shipped.id, shipped.reference]
    );
    const invoiced = await waitsForCapacityLock(
      pf,
      () => agent.post(`/api/factory/dispatch-batches/${batchId}/generate-invoice`).send({}),
      [["customer_dispatch_batches", batchId]]
    );
    expect(invoiced.status, invoiced.text).toBeLessThan(500);
  });
});
