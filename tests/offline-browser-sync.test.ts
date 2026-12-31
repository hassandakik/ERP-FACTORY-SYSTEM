/**
 * Standalone browser offline mode (Phases 13–15): a laptop's browser delivers
 * the operations it recorded offline straight to the cloud
 * (/api/offline/browser-sync/*), on the full application schema.
 *
 * It must apply each operation exactly once, take the actor from the session,
 * report conflicts without writing, let only an Admin/Developer approve an
 * overridable conflict, and resolve records the browser itself created offline.
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { randomUUID } from "node:crypto";
import request from "supertest";
import { pool } from "../server/db";
import * as microcache from "../server/routes/performance/readMicrocache";
import { cleanupTestData, closeTestServer, seedTestData, type TestContext } from "./setup";
import { getCompanyBusinessDate } from "../server/lib/dateUtils";

const PREFIX = "brwsync";
const DEVICE = randomUUID();
let ctx: TestContext;
let agent: ReturnType<typeof request.agent>;
let stockGroupId: number;
let location2: number;
let localRef = 1_000_000_000;

function op(kind: string, input: Record<string, unknown>, extra: Record<string, unknown> = {}) {
  localRef += 1;
  return {
    deviceId: DEVICE,
    operationId: randomUUID(),
    kind,
    localRef,
    capturedAt: new Date().toISOString(),
    input,
    ...extra,
  };
}

const OPERATIONS = "/api/offline/browser-sync/operations";

function deliver(body: { operationId: string; [key: string]: unknown }, discard = false) {
  return agent
    .post(discard ? OPERATIONS + "/discard" : OPERATIONS)
    .set("X-Offline-Company-Id", String(ctx.companyId))
    .set("X-Offline-User-Id", String(ctx.userId))
    .set("X-Idempotency-Key", body.operationId)
    .send(body);
}

async function quantity(stockItemId: number, locationId = ctx.locationId): Promise<number> {
  const row = await pool.query(
    "SELECT quantity::numeric AS q FROM inventory WHERE company_id = $1 AND location_id = $2 AND stock_item_id = $3",
    [ctx.companyId, locationId, stockItemId]
  );
  return Number(row.rows[0]?.q ?? 0);
}

beforeAll(async () => {
  process.env.OFFLINE_BROWSER_SYNC_ENABLED = "1";
  ctx = await seedTestData(PREFIX);
  const group = await pool.query("SELECT id FROM stock_groups WHERE company_id = $1 ORDER BY id LIMIT 1", [
    ctx.companyId,
  ]);
  stockGroupId = Number(group.rows[0].id);
  const loc = await pool.query("INSERT INTO locations (company_id, code, name) VALUES ($1, $2, $3) RETURNING id", [
    ctx.companyId,
    `${PREFIX.toUpperCase()}-L2`,
    `${PREFIX} second`,
  ]);
  location2 = Number(loc.rows[0].id);
  agent = request.agent(ctx.app);
  await agent.post("/api/auth/login").send({ username: `${PREFIX}_testuser`, password: "testpassword123" });
  await agent.post("/api/auth/set-company").send({ companyId: ctx.companyId });
}, 120_000);

afterAll(async () => {
  for (const table of ["factory_edge_applied_events", "factory_edge_stock_item_map"]) {
    await pool.query(`ALTER TABLE ${table} DISABLE TRIGGER USER`);
    await pool.query(`DELETE FROM ${table} WHERE site_id = $1`, [DEVICE]);
    await pool.query(`ALTER TABLE ${table} ENABLE TRIGGER USER`);
  }
  delete process.env.OFFLINE_BROWSER_SYNC_ENABLED;
  await cleanupTestData(PREFIX);
  closeTestServer();
}, 60_000);

describe("Browser offline sync: switched off", () => {
  it("answers 404 and writes nothing unless OFFLINE_BROWSER_SYNC_ENABLED=1", async () => {
    process.env.OFFLINE_BROWSER_SYNC_ENABLED = "0";
    try {
      const res = await deliver(
        op("stock.quick-adjust.v1", {
          stockItemId: ctx.stockItemIds[0],
          locationId: ctx.locationId,
          quantity: "1",
          type: "add",
        })
      );
      expect(res.status).toBe(404);
      expect(res.body.code).toBe("OFFLINE_BROWSER_SYNC_DISABLED");
    } finally {
      process.env.OFFLINE_BROWSER_SYNC_ENABLED = "1";
    }
  });
});

describe("Browser offline sync: exactly once", () => {
  it("applies a quick adjust once, returns the same receipt for a lost acknowledgement, and refuses a changed replay", async () => {
    const before = await quantity(ctx.stockItemIds[0]);
    const body = op("stock.quick-adjust.v1", {
      stockItemId: ctx.stockItemIds[0],
      locationId: ctx.locationId,
      quantity: "4",
      type: "add",
    });
    const first = await deliver(body);
    expect(first.status, JSON.stringify(first.body)).toBe(200);
    expect(first.body).toMatchObject({ operationId: body.operationId, outcome: "cloud-applied", replayed: false });
    expect(await quantity(ctx.stockItemIds[0])).toBe(before + 4);

    const again = await deliver(body);
    expect(again.status).toBe(200);
    expect(again.body).toMatchObject({ operationId: body.operationId, cloudRef: first.body.cloudRef, replayed: true });
    expect(await quantity(ctx.stockItemIds[0])).toBe(before + 4);

    const changed = await deliver({ ...body, input: { ...body.input, quantity: "9" } });
    expect(changed.status).toBe(409);
    expect(changed.body.code).toBe("OFFLINE_BROWSER_DIVERGENT_REPLAY");

    const receipts = await agent
      .post("/api/offline/browser-sync/receipts")
      .send({ deviceId: DEVICE, operationIds: [body.operationId, randomUUID()] });
    expect(receipts.status).toBe(200);
    expect(receipts.body.receipts).toEqual([expect.objectContaining({ operationId: body.operationId })]);
  });

  it("rejects a missing or stale owner and a changed key even on the device's first submission", async () => {
    const body = op(
      "stock.quick-adjust.v1",
      {
        stockItemId: ctx.stockItemIds[0],
        locationId: ctx.locationId,
        quantity: "1",
        type: "add",
      },
      { deviceId: randomUUID() }
    );
    const before = await quantity(ctx.stockItemIds[0]);
    for (const route of [OPERATIONS, OPERATIONS + "/discard"]) {
      const headers = {
        "X-Offline-Company-Id": String(ctx.companyId),
        "X-Offline-User-Id": String(ctx.userId),
        "X-Idempotency-Key": body.operationId,
      };
      for (const wrong of [
        {},
        { ...headers, "X-Offline-Company-Id": String(ctx.companyId + 1) },
        { ...headers, "X-Offline-User-Id": "other-user" },
        { ...headers, "X-Idempotency-Key": randomUUID() },
      ]) {
        const res = await agent.post(route).set(wrong).send(body);
        expect(res.status).toBe(409);
        expect(res.body.code).toBe("OFFLINE_SCOPE_MISMATCH");
      }
    }
    const row = await pool.query("SELECT 1 FROM factory_edge_applied_events WHERE site_id = $1", [body.deviceId]);
    expect(row.rows).toHaveLength(0);
    expect(await quantity(ctx.stockItemIds[0])).toBe(before);
  });

  it("serializes two submissions and refuses to reuse the device reference or move a receipt", async () => {
    const before = await quantity(ctx.stockItemIds[0]);
    const body = op("stock.quick-adjust.v1", {
      stockItemId: ctx.stockItemIds[0],
      locationId: ctx.locationId,
      quantity: "1",
      type: "add",
    });
    const pair = await Promise.all([deliver(body), deliver(body)]);
    for (const res of pair) {
      expect(res.status, JSON.stringify(res.body)).toBe(200);
      expect(res.body).toMatchObject({
        companyId: ctx.companyId,
        userId: String(ctx.userId),
        deviceId: body.deviceId,
        localRef: body.localRef,
        operationId: body.operationId,
        kind: body.kind,
        outcome: "cloud-applied",
      });
    }
    expect(pair.filter((res) => res.body.replayed)).toHaveLength(1);
    expect(pair[0].body.cloudRef).toBe(pair[1].body.cloudRef);
    for (const other of [
      { ...body, operationId: randomUUID() },
      { ...body, deviceId: randomUUID() },
    ]) {
      const collision = await deliver(other);
      expect(collision.status).toBe(409);
      expect(collision.body.code).toBe("OFFLINE_BROWSER_DIVERGENT_REPLAY");
    }
    const discard = await deliver(body, true);
    expect(discard.body).toMatchObject({ ...pair[0].body, replayed: true });
    expect(await quantity(ctx.stockItemIds[0])).toBe(before + 1);
  });

  it("rejects spoofed identities and unsupported side effects without writing a receipt", async () => {
    const before = await quantity(ctx.stockItemIds[0]);
    for (const spoof of [{ actorUserId: "other" }, { targetCompanyId: ctx.companyId + 1 }, { voucherId: 42 }]) {
      const body = op("stock.quick-adjust.v1", {
        stockItemId: ctx.stockItemIds[0],
        locationId: ctx.locationId,
        quantity: "1",
        type: "add",
        ...spoof,
      });
      const res = await deliver(body);
      expect(res.status).toBe(422);
      expect(res.body.code).toBe("OFFLINE_BROWSER_INPUT_INVALID");
      const found = await pool.query(
        "SELECT 1 FROM factory_edge_applied_events WHERE site_id = $1 AND operation_id = $2",
        [body.deviceId, body.operationId]
      );
      expect(found.rows).toHaveLength(0);
    }
    expect(await quantity(ctx.stockItemIds[0])).toBe(before);
  });

  it("refuses input it cannot accept, without writing", async () => {
    const res = await deliver(
      op("stock.quick-adjust.v1", {
        stockItemId: ctx.stockItemIds[0],
        locationId: ctx.locationId,
        quantity: "1",
        type: "wipe",
      })
    );
    expect(res.status).toBe(422);
    const unknown = await deliver(op("factory.payroll.v1", {}));
    expect(unknown.status).toBe(422);
    expect(unknown.body.code).toBe("OFFLINE_BROWSER_KIND_NOT_SUPPORTED");
  });
});

describe("Browser offline sync: conflicts", () => {
  it("reports a subtraction below zero as an overridable conflict, writes nothing, and applies it when an Admin approves", async () => {
    const item = ctx.stockItemIds[1] ?? ctx.stockItemIds[0];
    const before = await quantity(item);
    const body = op("stock.quick-adjust.v1", {
      stockItemId: item,
      locationId: ctx.locationId,
      quantity: String(before + 50),
      type: "subtract",
    });
    const held = await deliver(body);
    expect(held.status, JSON.stringify(held.body)).toBe(409);
    expect(held.body).toMatchObject({ code: "PHASE9_STOCK_WOULD_GO_NEGATIVE", overridable: true });
    expect(await quantity(item)).toBe(before);

    const wrong = await deliver({ ...body, override: "PHASE9_STOCK_ITEM_MISSING" });
    expect(wrong.status).toBe(403);

    const approved = await deliver({ ...body, override: "PHASE9_STOCK_WOULD_GO_NEGATIVE" });
    expect(approved.status, JSON.stringify(approved.body)).toBe(200);
    expect(await quantity(item)).toBe(before - (before + 50));
  });

  it("records a discarded operation as rejected and leaves the cloud untouched", async () => {
    const body = op("stock.quick-adjust.v1", {
      stockItemId: ctx.stockItemIds[0],
      locationId: ctx.locationId,
      quantity: "2",
      type: "add",
    });
    const before = await quantity(ctx.stockItemIds[0]);
    const res = await deliver(body, true);
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ outcome: "rejected-conflict", cloudRef: null });
    expect(await quantity(ctx.stockItemIds[0])).toBe(before);
    // Sending it afterwards returns the rejection, never applies it.
    const later = await deliver(body);
    expect(later.body).toMatchObject({ outcome: "rejected-conflict", replayed: true });
    expect(await quantity(ctx.stockItemIds[0])).toBe(before);
  });
});

describe("Browser offline sync: records the browser created offline", () => {
  it("creates a stock item offline; a stock change and a transfer naming it land on the cloud item, and the transfer waits until the item exists", async () => {
    const code = `${PREFIX.toUpperCase()}-${Date.now() % 100000}`;
    const create = op("stock.item-create.v1", { code, name: `Offline item ${code}`, uom: "PCS", stockGroupId });
    const transfer = op("stock.transfer.v1", {
      sourceLocationId: ctx.locationId,
      destinationLocationId: location2,
      effectiveDate: new Date().toISOString().slice(0, 10),
      notes: "offline transfer",
      allowNegativeInventory: true,
      items: [{ stockItemId: create.localRef, quantity: "1", rate: "2" }],
    });
    const early = await deliver(transfer);
    expect(early.status, JSON.stringify(early.body)).toBe(202);
    expect(early.body.code).toBe("PHASE9_STOCK_ITEM_NOT_YET_SYNCED");

    const created = await deliver(create);
    expect(created.status, JSON.stringify(created.body)).toBe(200);
    const item = await pool.query("SELECT id FROM stock_items WHERE company_id = $1 AND code = $2", [
      ctx.companyId,
      code,
    ]);
    expect(Number(item.rows[0].id)).toBe(created.body.cloudRef);

    // Stock added offline to the new item, named by its local id too.
    const stocked = await deliver(
      op("stock.quick-adjust.v1", {
        stockItemId: create.localRef,
        locationId: ctx.locationId,
        quantity: "5",
        type: "add",
      })
    );
    expect(stocked.status, JSON.stringify(stocked.body)).toBe(200);
    expect(await quantity(created.body.cloudRef)).toBe(5);

    const moved = await deliver(transfer);
    expect(moved.status, JSON.stringify(moved.body)).toBe(200);
    const line = await pool.query("SELECT stock_item_id FROM stock_transfer_items WHERE transfer_id = $1", [
      moved.body.cloudRef,
    ]);
    expect(line.rows.map((row) => Number(row.stock_item_id))).toEqual([created.body.cloudRef]);
  });
});

describe("Browser offline sync: money and sales", () => {
  it("posts a Payment saved offline once, through the normal posting code", async () => {
    const supplier = await pool.query(
      `INSERT INTO suppliers (company_id, code, legal_name, email, opening_balance, active, stock_group_id)
       VALUES ($1, $2, 'Offline Supplier', 'offline@brwsync.test', '0', true, $3) RETURNING id`,
      [ctx.companyId, `${PREFIX}-SUP-${ctx.companyId}`, ctx.stockGroupId]
    );
    const bank = await pool.query(
      `INSERT INTO bank_accounts (company_id, code, name, bank_name, account_number, opening_balance, opening_balance_side, active)
       VALUES ($1, $2, 'Laptop Bank', 'Laptop Bank', 'BRW-001', '0', 'Dr', true) RETURNING id`,
      [ctx.companyId, `${PREFIX}-BANK-${ctx.companyId}`]
    );
    const body = op("voucher.payment-receipt.v1", {
      voucherType: "Payment",
      voucherDate: getCompanyBusinessDate(null),
      paymentAccountType: "supplier",
      paymentAccountId: Number(supplier.rows[0].id),
      entries: [{ accountType: "bank", accountId: Number(bank.rows[0].id), amount: "37.50" }],
      notes: "Paid while offline",
    });
    const first = await deliver(body);
    expect(first.status, JSON.stringify(first.body)).toBe(200);
    const again = await deliver(body);
    expect(again.body).toMatchObject({ cloudRef: first.body.cloudRef, replayed: true });
    const vouchers = await pool.query(
      "SELECT count(*)::int AS n, max(total_amount)::numeric AS total FROM vouchers WHERE company_id = $1 AND id = $2",
      [ctx.companyId, first.body.cloudRef]
    );
    expect(vouchers.rows[0]).toMatchObject({ n: 1 });
    expect(Number(vouchers.rows[0].total)).toBe(37.5);
  });

  it("refuses a POS sale when the original sale ID changed or a shift would be lost", async () => {
    const before = await quantity(ctx.stockItemIds[0]);
    const body = op("pos.sale.v1", {
      locationId: ctx.locationId,
      cashAccountId: ctx.cashAccountId,
      items: [{ stockItemId: ctx.stockItemIds[0], quantity: 1, rate: 10 }],
    });
    const changed = await deliver({ ...body, input: { ...body.input, clientSaleId: randomUUID() } });
    expect(changed.status).toBe(409);
    expect(changed.body.code).toBe("OFFLINE_BROWSER_DIVERGENT_REPLAY");
    const shift = await deliver({ ...body, input: { ...body.input, shiftId: 123 } });
    expect(shift.status).toBe(422);
    expect(shift.body.code).toBe("OFFLINE_BROWSER_INPUT_INVALID");
    expect(await quantity(ctx.stockItemIds[0])).toBe(before);
  });

  it("cannot discard a committed sale without a receipt or recover different lines with the same total", async () => {
    const before = await quantity(ctx.stockItemIds[0]);
    const clientSaleId = randomUUID();
    const input = {
      clientSaleId,
      locationId: ctx.locationId,
      cashAccountId: ctx.cashAccountId,
      voucherDate: getCompanyBusinessDate(null),
      items: [{ stockItemId: ctx.stockItemIds[0], quantity: 1, rate: 10 }],
    };
    // The independent sale service committed, but there is no offline receipt.
    const live = await agent.post("/api/pos/sales").send(input);
    expect(live.status, JSON.stringify(live.body)).toBe(200);
    const body = op("pos.sale.v1", input, { operationId: clientSaleId });
    const discard = await deliver(body, true);
    expect(discard.status).toBe(409);
    expect(discard.body.code).toBe("OFFLINE_BROWSER_SALE_UNCONFIRMED");
    const different = await deliver({
      ...body,
      input: { ...input, items: [{ stockItemId: ctx.stockItemIds[0], quantity: 2, rate: 5 }] },
    });
    expect(different.status).toBe(409);
    expect(different.body.code).toBe("OFFLINE_BROWSER_DIVERGENT_REPLAY");
    expect(await quantity(ctx.stockItemIds[0])).toBe(before - 1);
    const found = await pool.query(
      "SELECT 1 FROM factory_edge_applied_events WHERE site_id = $1 AND operation_id = $2",
      [body.deviceId, body.operationId]
    );
    expect(found.rows).toHaveLength(0);
  });

  it("rechecks view-only status after the operation was captured", async () => {
    const before = await quantity(ctx.stockItemIds[0]);
    const body = op("stock.quick-adjust.v1", {
      stockItemId: ctx.stockItemIds[0],
      locationId: ctx.locationId,
      quantity: "1",
      type: "add",
    });
    const change = "UPDATE user_company_roles SET pos_view_only = $3 WHERE user_id = $1 AND company_id = $2";
    await pool.query(change, [ctx.userId, ctx.companyId, true]);
    try {
      const res = await deliver(body);
      expect(res.status).toBe(403);
      expect(await quantity(ctx.stockItemIds[0])).toBe(before);
    } finally {
      await pool.query(change, [ctx.userId, ctx.companyId, false]);
    }
  });

  it("records a POS cash sale once, clears the verified company cache, and refuses one with no account", async () => {
    using invalidate = vi.spyOn(microcache, "invalidateCommittedReadCaches");
    const before = await quantity(ctx.stockItemIds[0]);
    const body = op("pos.sale.v1", {
      locationId: ctx.locationId,
      cashAccountId: ctx.cashAccountId,
      items: [{ stockItemId: ctx.stockItemIds[0], quantity: 2, rate: 12.5 }],
    });
    const first = await deliver(body);
    expect(first.status, JSON.stringify(first.body)).toBe(200);
    const again = await deliver(body);
    expect(again.body).toMatchObject({ cloudRef: first.body.cloudRef, replayed: true });
    expect(await quantity(ctx.stockItemIds[0])).toBe(before - 2);
    expect(invalidate.mock.calls).toEqual(
      Array.from({ length: 2 }, () => [{ companyIds: [ctx.companyId], topics: ["pos", "inventory", "accounting"] }])
    );
    invalidate.mockClear();

    const noAccount = await deliver(
      op("pos.sale.v1", {
        locationId: ctx.locationId,
        items: [{ stockItemId: ctx.stockItemIds[0], quantity: 1, rate: 1 }],
      })
    );
    expect(noAccount.status).toBe(422);
    expect(noAccount.body.code).toBe("OFFLINE_POS_ACCOUNT_REQUIRED");
    expect(invalidate).not.toHaveBeenCalled();
  });
});

describe("Browser offline sync: device binding", () => {
  it("refuses a device id that another user's operations already use", async () => {
    const foreignDevice = randomUUID();
    await pool.query(
      `INSERT INTO factory_edge_applied_events
         (site_id, stream, sequence, operation_id, company_id, actor_user_id, operation_kind,
          local_ref, cloud_ref, payload_sha256, business_date, outcome)
       VALUES ($1, 'stock', 1, $2, $3, 'another-user', 'stock.quick-adjust.v1', 1, NULL, $4, NULL, 'rejected-conflict')`,
      [foreignDevice, randomUUID(), ctx.companyId, "0".repeat(64)]
    );
    try {
      const res = await deliver({
        ...op("stock.quick-adjust.v1", {
          stockItemId: ctx.stockItemIds[0],
          locationId: ctx.locationId,
          quantity: "1",
          type: "add",
        }),
        deviceId: foreignDevice,
      });
      expect(res.status).toBe(403);
      expect(res.body.code).toBe("OFFLINE_BROWSER_DEVICE_BOUND");
    } finally {
      await pool.query("ALTER TABLE factory_edge_applied_events DISABLE TRIGGER USER");
      await pool.query("DELETE FROM factory_edge_applied_events WHERE actor_user_id = 'another-user'");
      await pool.query("ALTER TABLE factory_edge_applied_events ENABLE TRIGGER USER");
    }
  });
});

describe("Production browser POS cash pilot", () => {
  it("only accepts a new USD cash sale at the cashier's assigned till", async () => {
    process.env.OFFLINE_BROWSER_POS_CASH_ENABLED = "1";
    delete process.env.OFFLINE_BROWSER_SYNC_ENABLED;
    try {
      const call = (body: ReturnType<typeof op>, session = agent) =>
        session
          .post(OPERATIONS)
          .set("X-Client-Date", getCompanyBusinessDate(null))
          .set("X-Offline-Company-Id", String(ctx.companyId))
          .set("X-Offline-User-Id", String(ctx.userId))
          .set("X-Idempotency-Key", String(body.operationId))
          .send(body);
      const unsupported = await call(op("stock.quick-adjust.v1", {}));
      expect(unsupported.status).toBe(422);
      const id = randomUUID();
      const input = {
        clientSaleId: id,
        locationId: ctx.locationId,
        paymentAccountId: ctx.cashAccountId,
        paymentAccountType: "cash",
        currency: "USD",
        voucherDate: getCompanyBusinessDate(null),
        items: [{ stockItemId: ctx.stockItemIds[0], quantity: 1, rate: 25 }],
      };
      const operation = op("pos.sale.v1", input, { operationId: id });
      expect((await call(operation)).status).toBe(403);
      await pool.query(
        "UPDATE user_company_roles SET role='POS', assigned_location_id=$3, cash_account_id=$4, pos_station=1 WHERE user_id=$1 AND company_id=$2",
        [ctx.userId, ctx.companyId, ctx.locationId, ctx.cashAccountId]
      );
      await pool.query("INSERT INTO user_locations (user_id, company_id, location_id) VALUES ($1,$2,$3)", [
        ctx.userId,
        ctx.companyId,
        ctx.locationId,
      ]);
      await pool.query(
        "INSERT INTO user_location_cash_accounts (user_id, company_id, location_id, cash_account_id, pos_station) VALUES ($1,$2,$3,$4,1)",
        [ctx.userId, ctx.companyId, ctx.locationId, ctx.cashAccountId]
      );
      const cashier = request.agent(ctx.app);
      await cashier.post("/api/auth/login").send({ username: `${PREFIX}_testuser`, password: "testpassword123" });
      expect((await call({ ...operation, input: { ...input, locationId: location2 } }, cashier)).status).toBe(403);
      expect((await call({ ...operation, input: { ...input, currency: "ZMW" } }, cashier)).status).toBe(422);
      const before = await quantity(ctx.stockItemIds[0]);
      const first = await call(operation, cashier);
      expect(first.status, JSON.stringify(first.body)).toBe(200);
      expect((await call(operation, cashier)).body).toMatchObject({ replayed: true, cloudRef: first.body.cloudRef });

      const tomorrow = new Date(Date.parse(input.voucherDate) + 86_400_000).toISOString().slice(0, 10);
      const nextDay = (body: typeof operation) =>
        cashier
          .post(OPERATIONS)
          .set("X-Client-Date", tomorrow)
          .set("X-Offline-Company-Id", String(ctx.companyId))
          .set("X-Offline-User-Id", String(ctx.userId))
          .set("X-Idempotency-Key", String(body.operationId))
          .send(body);
      const recovered = await nextDay(operation);
      expect(recovered.status, JSON.stringify(recovered.body)).toBe(200);
      expect(recovered.body).toMatchObject({ replayed: true, cloudRef: first.body.cloudRef });
      expect(
        (await nextDay({ ...operation, input: { ...input, items: [{ ...input.items[0], rate: 30 }] } })).status
      ).toBe(409);
      const freshId = randomUUID();
      const stale = await nextDay(op("pos.sale.v1", { ...input, clientSaleId: freshId }, { operationId: freshId }));
      expect(stale.status).toBe(422);
      expect(await quantity(ctx.stockItemIds[0])).toBe(before - 1);
    } finally {
      delete process.env.OFFLINE_BROWSER_POS_CASH_ENABLED;
      process.env.OFFLINE_BROWSER_SYNC_ENABLED = "1";
      await pool.query("DELETE FROM user_location_cash_accounts WHERE user_id=$1 AND company_id=$2", [
        ctx.userId,
        ctx.companyId,
      ]);
      await pool.query("DELETE FROM user_locations WHERE user_id=$1 AND company_id=$2", [ctx.userId, ctx.companyId]);
      await pool.query(
        "UPDATE user_company_roles SET role='Admin', assigned_location_id=NULL, cash_account_id=NULL, pos_station=NULL WHERE user_id=$1 AND company_id=$2",
        [ctx.userId, ctx.companyId]
      );
    }
  });
});
