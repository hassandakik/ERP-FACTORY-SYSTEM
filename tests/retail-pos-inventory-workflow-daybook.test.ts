/**
 * Retail transfer Daybook documents against PostgreSQL, split from
 * tests/retail-pos-inventory-workflow-integration.test.ts over the shared seed
 * in tests/helpers/retailPosInventoryWorkflowFixture.ts. Opening a grouped
 * transfer from the Daybook, editing its stock delta and refusing stale or
 * excessive edits must leave the Retail stock sub-ledger equal to
 * RETAIL-INVENTORY, nothing in RETAIL-IN-TRANSIT, and the sales, cash and
 * receivable ledgers reconciled.
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { pool } from "../server/db";
import {
  actAs,
  agent,
  capId,
  ctx,
  customerId,
  customerLedger,
  ledgerBalance,
  reconciliation,
  setupRetailPosWorkflow,
  shirtId,
  stock,
  teardownRetailPosWorkflow,
} from "./helpers/retailPosInventoryWorkflowFixture";

const PREFIX = "retailposdaybook";

beforeAll(() => setupRetailPosWorkflow(PREFIX), 120000);
afterAll(() => teardownRetailPosWorkflow(), 120000);

describe("Retail transfer Daybook documents", () => {
  // Owners may not delete vouchers or edit Daybook documents (#1754); these are Admin actions.
  beforeAll(() => actAs("Admin"));
  afterAll(() => actAs("Owner"));

  it("groups items, opens the transfer, safely edits the stock delta, and refuses stale or excessive edits", async () => {
    const fromLocationId = ctx.locationId;
    const toLocationId = ctx.location2Id;
    const original = await Promise.all([
      stock(shirtId, fromLocationId),
      stock(shirtId, toLocationId),
      stock(capId, fromLocationId),
      stock(capId, toLocationId),
    ]);
    const body = {
      idempotencyKey: "rpiw-grouped-daybook-transfer",
      fromLocationId,
      toLocationId,
      items: [
        { variantId: shirtId, quantity: 1 },
        { variantId: capId, quantity: 1 },
      ],
      notes: "Grouped transfer",
    };
    const created = await agent.post("/api/pos/retail/transfers").send(body);
    expect(created.status, created.text).toBe(201);
    const id = Number(created.body.operationId);
    expect(id).toBeGreaterThan(0);
    const url = "/api/daybook/retail-transfers/" + id;
    const opened = await agent.get(url);
    expect(opened.status, opened.text).toBe(200);
    expect(opened.body).toMatchObject({
      id,
      voucherNumber: "RETAIL-TRANSFER-" + id,
      fromLocationId,
      toLocationId,
      revision: 0,
      canEditItems: true,
      items: expect.arrayContaining([
        expect.objectContaining({ variantId: shirtId, quantity: 1 }),
        expect.objectContaining({ variantId: capId, quantity: 1 }),
      ]),
    });
    expect(opened.body.items).toHaveLength(2);
    const daybook = await agent.get("/api/daybook").query({
      retailTransfers: "1",
      startDate: opened.body.voucherDate,
      endDate: opened.body.voucherDate,
      voucherType: "Stock Transfer",
      search: opened.body.voucherNumber,
      limit: 50,
    });
    expect(daybook.status, daybook.text).toBe(200);
    expect(daybook.body.items).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          _type: "voucher",
          data: expect.objectContaining({ retailTransferId: id, voucherType: "Stock Transfer" }),
        }),
      ])
    );
    const edited = await agent.patch(url).send({
      expectedRevision: 0,
      items: [{ variantId: shirtId, quantity: 2 }],
      notes: "Corrected",
    });
    expect(edited.status, edited.text).toBe(200);
    expect(edited.body).toMatchObject({
      revision: 1,
      notes: "Corrected",
      items: [expect.objectContaining({ variantId: shirtId, quantity: 2 })],
    });
    expect((await stock(shirtId, fromLocationId)).q).toBe(original[0].q - 2);
    expect((await stock(shirtId, toLocationId)).q).toBe(original[1].q + 2);
    expect((await stock(capId, fromLocationId)).q).toBe(original[2].q);
    expect((await stock(capId, toLocationId)).q).toBe(original[3].q);
    const stale = await agent.patch(url).send({
      expectedRevision: 0,
      items: [{ variantId: shirtId, quantity: 1 }],
      notes: "Stale",
    });
    expect(stale.status).toBe(409);
    const impossible = await agent.patch(url).send({
      expectedRevision: 1,
      items: [{ variantId: shirtId, quantity: 100000 }],
      notes: "Insufficient",
    });
    expect(impossible.status).toBe(409);
    const replay = await agent.post("/api/pos/retail/transfers").send(body);
    expect(replay.status, replay.text).toBe(200);
    expect(replay.body).toMatchObject({ replayed: true, operationId: id });
    expect((await agent.get(url)).body).toMatchObject({ revision: 1, notes: "Corrected" });
    expect((await stock(shirtId, fromLocationId)).q).toBe(original[0].q - 2);
    expect(await reconciliation()).toMatchObject({ difference: "0.00" });

    const staleDelete = await agent.delete(url).send({ expectedRevision: 0 });
    expect(staleDelete.status).toBe(409);
    expect((await stock(shirtId, fromLocationId)).q).toBe(original[0].q - 2);
    const removed = await agent.delete(url).send({ expectedRevision: 1 });
    expect(removed.status, removed.text).toBe(200);
    expect(removed.body).toMatchObject({ deleted: true, replayed: false, operationId: id });
    const quantities = async () =>
      Promise.all([
        stock(shirtId, fromLocationId),
        stock(shirtId, toLocationId),
        stock(capId, fromLocationId),
        stock(capId, toLocationId),
      ]).then((rows) => rows.map((row) => row.q));
    expect(await quantities()).toEqual(original.map((row) => row.q));
    expect((await agent.get(url)).status).toBe(404);
    expect(
      (
        await agent.patch(url).send({
          expectedRevision: 2,
          items: [{ variantId: shirtId, quantity: 1 }],
          notes: "Deleted",
        })
      ).status
    ).toBe(409);
    const deletedAgain = await agent.delete(url).send({ expectedRevision: 1 });
    expect(deletedAgain.status, deletedAgain.text).toBe(200);
    expect(deletedAgain.body).toMatchObject({ deleted: true, replayed: true });
    expect(await quantities()).toEqual(original.map((row) => row.q));
    expect((await agent.post("/api/pos/retail/transfers").send(body)).status).toBe(409);
    const listedAgain = await agent.get("/api/daybook").query({
      retailTransfers: "1",
      startDate: opened.body.voucherDate,
      endDate: opened.body.voucherDate,
      voucherType: "Stock Transfer",
      search: opened.body.voucherNumber,
      limit: 50,
    });
    expect(listedAgain.status, listedAgain.text).toBe(200);
    expect(listedAgain.body.items).toEqual([]);
    expect(await reconciliation()).toMatchObject({ difference: "0.00" });
  });
});

describe("Final reconciliation", () => {
  it("ties Retail cash, receivables, inventory and the sales report to the posted ledger", async () => {
    // Cash: every cash tender less every cash refund equals the RETAIL-CASH ledger.
    const cash = await pool.query(
      `SELECT COALESCE(SUM(CASE WHEN payment_type = 'payment' THEN amount ELSE -amount END), 0)::numeric(20,2)::text AS net
         FROM retail_pos_payments WHERE company_id = $1 AND method = 'cash'`,
      [ctx.companyId]
    );
    expect(await ledgerBalance("RETAIL-CASH")).toBe(cash.rows[0].net);

    // Customer: on-account sales less receivable reversals less account credits.
    const receivable = await pool.query(
      `SELECT COALESCE(SUM(CASE
                WHEN method = 'credit' AND payment_type = 'payment' THEN amount
                WHEN method IN ('credit', 'store_credit') AND payment_type = 'refund' THEN -amount
                ELSE 0 END), 0)::numeric(20,2)::text AS net
         FROM retail_pos_payments WHERE company_id = $1`,
      [ctx.companyId]
    );
    expect(await customerLedger()).toBe(receivable.rows[0].net);
    const balance = await agent.get(`/api/pos/retail/customers/${customerId}/balance`);
    expect(balance.body.balance).toBeCloseTo(Number(receivable.rows[0].net), 2);

    // Inventory: sub-ledger equals RETAIL-INVENTORY; nothing is left in transit.
    expect(await reconciliation()).toMatchObject({ difference: "0.00" });
    expect(await ledgerBalance("RETAIL-IN-TRANSIT")).toBe("0.00");

    // Sales report revenue equals posted net Retail revenue (no tax/discounts here).
    const from = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();
    const to = new Date(Date.now() + 60 * 1000).toISOString();
    const dashboard = await agent.get(
      `/api/retail/reporting/dashboard?from=${encodeURIComponent(from)}&to=${encodeURIComponent(to)}`
    );
    expect(dashboard.status).toBe(200);
    const revenue = -Number(await ledgerBalance("RETAIL-SALES"));
    expect(Number(dashboard.body.summary.revenue)).toBeCloseTo(revenue, 2);
    const cogs = Number(await ledgerBalance("RETAIL-COGS"));
    expect(Number(dashboard.body.summary.cogs)).toBeCloseTo(cogs, 2);
  });
});
