/**
 * Audit S-05: money/stock create routes that had no server-side dedupe now take
 * a request identity (X-Idempotency-Key or body clientRequestId, the same
 * transports as every other protected write) and claim it inside their own
 * business transaction (withOptionalDurableFinancialOperation). A retried
 * request replays the committed document instead of creating a second one; the
 * same identity with a different payload is refused.
 *
 * Also: waste dispatch numbers are allocated inside the transaction, so two
 * concurrent dispatches never share a number and a deletion does not
 * make the next dispatch take a number that is still in use.
 *
 * Real app, real PostgreSQL.
 */
import request from "supertest";
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { pool } from "../server/db";
import { cleanupTestData, closeTestServer, seedTestData, type TestContext } from "./setup";

const PREFIX = "s05ident";
const today = new Date().toISOString().slice(0, 10);

let ctx: TestContext;
let agent: ReturnType<typeof request.agent>;
let brokerId: number;
let supplierId: number;

function countOf(result: { rows: Array<{ n: number | string }> }): number {
  return Number(result.rows[0].n);
}

async function stockItem(code: string, quantity: string) {
  const item = await pool.query<{ id: number }>(
    `INSERT INTO stock_items (company_id, code, name, uom, stock_group_id, active, opening_rate)
     VALUES ($1, $2::text, $2::text, 'PCS', $3, true, '2.00') RETURNING id`,
    [ctx.companyId, `${PREFIX}-${code}`, ctx.stockGroupId]
  );
  await pool.query(
    `INSERT INTO inventory (company_id, location_id, stock_item_id, quantity, average_rate, total_value)
     VALUES ($1, $2, $3, $4, '2', ($4::numeric * 2)::numeric(15,2))`,
    [ctx.companyId, ctx.locationId, item.rows[0].id, quantity]
  );
  return item.rows[0].id;
}

async function onHand(stockItemId: number): Promise<string> {
  const result = await pool.query<{ q: string }>(
    `SELECT quantity::numeric(20,3)::text AS q FROM inventory WHERE location_id = $1 AND stock_item_id = $2`,
    [ctx.locationId, stockItemId]
  );
  return result.rows[0].q;
}

beforeAll(async () => {
  ctx = await seedTestData(PREFIX);
  await pool.query(`UPDATE companies SET company_type = 'factory' WHERE id = $1`, [ctx.companyId]);
  agent = request.agent(ctx.app) as ReturnType<typeof request.agent>;
  const login = await agent
    .post("/api/auth/login")
    .send({ username: `${PREFIX}_testuser`, password: "testpassword123" });
  if (login.status !== 200) throw new Error(`Login failed: ${login.status} ${login.text}`);
  const selected = await agent.post("/api/auth/set-company").send({ companyId: ctx.companyId });
  if (selected.status !== 200) throw new Error(`set-company failed: ${selected.status} ${selected.text}`);

  const broker = await pool.query<{ id: number }>(
    `INSERT INTO factory_suppliers (company_id, name, parent_id, is_active, is_broker)
     VALUES ($1, $2, NULL, true, true) RETURNING id`,
    [ctx.companyId, `${PREFIX} Broker`]
  );
  brokerId = broker.rows[0].id;
  const supplier = await pool.query<{ id: number }>(
    `INSERT INTO factory_suppliers (company_id, name, parent_id, is_active, is_broker)
     VALUES ($1, $2, $3, true, false) RETURNING id`,
    [ctx.companyId, `${PREFIX} Supplier`, brokerId]
  );
  supplierId = supplier.rows[0].id;
  await pool.query(
    `INSERT INTO factory_containers
       (company_id, supplier_id, container_number, status, total_kg, rate_per_kg, currency_code, arrival_date)
     VALUES ($1, $2, $3, 'OFFLOADED', '1000', '1', 'AUD', '2026-05-01')`,
    [ctx.companyId, supplierId, `${PREFIX}-C1`]
  );
}, 120_000);

afterAll(async () => {
  if (ctx) {
    const cid = ctx.companyId;
    const quiet = (promise: Promise<unknown>) => promise.catch(() => undefined);
    await quiet(pool.query(`DELETE FROM factory_fx_allocations WHERE company_id = $1`, [cid]));
    await quiet(pool.query(`DELETE FROM factory_supplier_fx_transfers WHERE company_id = $1`, [cid]));
    await quiet(pool.query(`DELETE FROM factory_containers WHERE company_id = $1`, [cid]));
    await quiet(pool.query(`DELETE FROM factory_suppliers WHERE company_id = $1`, [cid]));
    await quiet(
      pool.query(
        `DELETE FROM bale_transfer_items WHERE transfer_id IN (SELECT id FROM bale_transfers WHERE company_id = $1)`,
        [cid]
      )
    );
    await quiet(pool.query(`DELETE FROM bale_transfers WHERE company_id = $1`, [cid]));
    await quiet(pool.query(`DELETE FROM production_bales WHERE company_id = $1`, [cid]));
    await cleanupTestData(PREFIX);
  }
  closeTestServer();
}, 120_000);

describe("supplier FX transfer request identity", () => {
  const body = () => ({
    fromSupplierId: supplierId,
    toSupplierId: brokerId,
    fromCurrencyCode: "AUD",
    fromAmount: "100.0000",
    fxRateToUsd: "0.66",
    toAmountUsd: "66.0000",
    date: today,
  });

  it("replays a retried transfer instead of posting a second one", async () => {
    const key = randomUUID();
    const first = await agent.post("/api/factory/supplier-fx-transfers").send({ ...body(), clientRequestId: key });
    expect(first.status, first.text).toBe(200);
    const retry = await agent.post("/api/factory/supplier-fx-transfers").send({ ...body(), clientRequestId: key });
    expect(retry.status, retry.text).toBe(200);
    expect(retry.body).toMatchObject({ id: first.body.id, replayed: true });
    expect(
      countOf(
        await pool.query<{ n: string }>(
          `SELECT count(*) AS n FROM factory_supplier_fx_transfers WHERE company_id = $1 AND notes IS NULL`,
          [ctx.companyId]
        )
      )
    ).toBe(1);

    // The header transport is the same identity.
    const byHeader = await agent.post("/api/factory/supplier-fx-transfers").set("X-Idempotency-Key", key).send(body());
    expect(byHeader.body).toMatchObject({ id: first.body.id, replayed: true });

    const reused = await agent
      .post("/api/factory/supplier-fx-transfers")
      .send({ ...body(), fromAmount: "101.0000", clientRequestId: key });
    expect(reused.status).toBe(409);
  });
});

describe("bulk FX settlement request identity", () => {
  it("replays a retried settlement before re-splitting the reduced balances", async () => {
    const key = randomUUID();
    const url = `/api/factory/suppliers/${brokerId}/bulk-fx-settlement`;
    const payload = { fromCurrencyCode: "AUD", totalAmount: "50", fxRateToUsd: "0.66", notes: `${PREFIX}-bulk` };
    const first = await agent.post(url).send({ ...payload, clientRequestId: key });
    expect(first.status, first.text).toBe(200);
    expect(first.body.transfers).toHaveLength(1);
    const retry = await agent.post(url).send({ ...payload, clientRequestId: key });
    expect(retry.status, retry.text).toBe(200);
    expect(retry.body).toMatchObject({ replayed: true, transfers: first.body.transfers });
    expect(
      countOf(
        await pool.query<{ n: string }>(
          `SELECT count(*) AS n FROM factory_supplier_fx_transfers WHERE company_id = $1 AND notes = $2`,
          [ctx.companyId, `${PREFIX}-bulk`]
        )
      )
    ).toBe(1);
  });
});

describe("bale transfer request identity", () => {
  it("replays a retried transfer instead of writing a second transfer document", async () => {
    const bale = await pool.query<{ id: number }>(
      `INSERT INTO production_bales (company_id, bale_code, barcode_value, location_id, status, weight_kg)
       VALUES ($1, $2, $2, $3, 'IN_STOCK', '40') RETURNING id`,
      [ctx.companyId, `${PREFIX}-B1`, ctx.locationId]
    );
    const payload = {
      sourceLocationId: ctx.locationId,
      destinationLocationId: ctx.location2Id,
      transferDate: today,
      items: [{ productionBaleId: bale.rows[0].id, weightKg: "40", costPerKg: "1", totalCost: "40" }],
      clientRequestId: randomUUID(),
    };
    const first = await agent.post("/api/bale-transfers").send(payload);
    expect(first.status, first.text).toBe(200);
    const retry = await agent.post("/api/bale-transfers").send(payload);
    expect(retry.status, retry.text).toBe(200);
    expect(retry.body).toMatchObject({ transferId: first.body.transferId, replayed: true });
    expect(
      countOf(
        await pool.query<{ n: string }>(`SELECT count(*) AS n FROM bale_transfers WHERE company_id = $1`, [
          ctx.companyId,
        ])
      )
    ).toBe(1);
  });
});

describe("waste dispatch request identity and numbering", () => {
  it("replays a retried dispatch instead of consuming the stock twice", async () => {
    const itemId = await stockItem("W1", "10");
    const payload = {
      locationId: ctx.locationId,
      dispatchDate: today,
      items: [{ stockItemId: itemId, quantity: 2 }],
      clientRequestId: randomUUID(),
    };
    const first = await agent.post("/api/waste-dispatches").send(payload);
    expect(first.status, first.text).toBe(200);
    const retry = await agent.post("/api/waste-dispatches").send(payload);
    expect(retry.status, retry.text).toBe(200);
    expect(retry.body).toMatchObject({ id: first.body.id, dispatchNumber: first.body.dispatchNumber, replayed: true });
    expect(await onHand(itemId)).toBe("8.000");
    expect(
      countOf(
        await pool.query<{ n: string }>(
          `SELECT count(*) AS n FROM waste_dispatch_items i JOIN waste_dispatches d ON d.id = i.dispatch_id
          WHERE d.company_id = $1 AND i.stock_item_id = $2`,
          [ctx.companyId, itemId]
        )
      )
    ).toBe(1);
  });

  it("numbers concurrent dispatches distinctly and never hands out a number still in use after a deletion", async () => {
    const itemId = await stockItem("W2", "20");
    const send = () =>
      agent.post("/api/waste-dispatches").send({
        locationId: ctx.locationId,
        dispatchDate: today,
        items: [{ stockItemId: itemId, quantity: 1 }],
      });
    const [a, b] = await Promise.all([send(), send()]);
    expect([a.status, b.status], `${a.text} ${b.text}`).toEqual([200, 200]);
    expect(a.body.dispatchNumber).not.toBe(b.body.dispatchNumber);
    expect(await onHand(itemId)).toBe("18.000");

    const numbers = [a.body.dispatchNumber, b.body.dispatchNumber].sort();
    const earlier = [a.body, b.body].find((d) => d.dispatchNumber === numbers[0]);
    expect((await agent.delete(`/api/waste-dispatches/${earlier.id}`)).status).toBe(200);
    const next = await send();
    expect(next.status, next.text).toBe(200);
    // count(*)+1 handed out the number the remaining later dispatch still holds.
    expect(next.body.dispatchNumber).not.toBe(numbers[1]);
    expect(next.body.dispatchNumber > numbers[1]).toBe(true);
  });
});
