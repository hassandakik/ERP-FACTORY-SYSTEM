/**
 * Full offline mode (Phase D1b, owner decision 2026-11-21): container Purchase
 * vouchers edited on a PC offline.
 *
 * The PC records `voucher.purchase-edit.v1` with the new lines and the SHA-256
 * of the voucher and its purchase order as it saw them. Proves: the edit
 * applies once through the live code (order lines and total, goods lines,
 * balanced voucher; a replay answers replayed); an order changed in the cloud
 * meanwhile is held, the cloud kept until an approver lets the PC's edit win;
 * a Manager's edit of a voucher dated another day is refused (the live rule,
 * judged on the day of the edit); a removed voucher is held; the evidence
 * refuses a voucher made on a PC; and the PC records the edit with the digest
 * the cloud checks.
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { randomUUID } from "node:crypto";
import request from "supertest";
import { Client } from "pg";
import { drizzle } from "drizzle-orm/node-postgres";
import * as schema from "@shared/schema";
import { businessToday } from "../server/lib/dateUtils";
import { pool } from "../server/db";
import { phase9PurchaseEditEnvelope, type Phase9PurchaseEditItem } from "../server/edge/purchaseEditEnvelope.mjs";
import { phase9PurchaseSnapshotTx } from "../server/edge/purchaseSnapshot";
import { capturePcPurchaseEditTx, pcPurchaseEditSnapshotTx } from "../server/services/vouchers/purchasePcCapture";
import { loadPcSyncPolicy } from "../server/offline/pcSync/tablePolicy.mjs";
import { prepareLocalDatabase } from "../scripts/pc-sync/local/localStore.mjs";
import { applyMigrations, databaseUrlFor } from "./helpers/migrateDisposableDatabase.mjs";
import { withFixtureTransaction } from "./helpers/voucherFixtureTransaction";
import { cleanupTestData, closeTestServer, seedTestData, type TestContext } from "./setup";
import { defined } from "@shared/defined";

const PREFIX = `pcpedit_${Date.now()}`;
const DEVICE = randomUUID();
const KIND = "voucher.purchase-edit.v1";
const CHANGED = "PHASE9_PURCHASE_CHANGED";
let ctx: TestContext;
let agent: ReturnType<typeof request.agent>;
let seq = 0;
let supplierId: number;
let expenseId: number;
let payableId: number;
const today = () => businessToday();
const next = (label: string) => `${PREFIX}-${label}-${(seq += 1)}`;

async function account(name: string, type: string) {
  const { rows } = await pool.query(
    `INSERT INTO ledger_accounts (company_id, code, name, account_type, opening_balance)
     VALUES ($1, $2, $3, $4, '0') RETURNING id`,
    [ctx.companyId, next("A").slice(0, 40), `${PREFIX} ${name}`, type]
  );
  return Number(rows[0].id);
}

/** A container purchase: voucher (goods 100 + freight 10), order with one line of 10 x 10. */
async function purchase(date = today()) {
  const containerId = Number(
    (
      await pool.query(
        `INSERT INTO containers (company_id, container_number, supplier_id, status, import_date, items_total, charges_total, grand_total)
         VALUES ($1, $2, $3, 'OTW', $4, '100', '10', '110') RETURNING id`,
        [ctx.companyId, next("CNT"), supplierId, date]
      )
    ).rows[0].id
  );
  const voucherId = await withFixtureTransaction(async (client) => {
    const v = await client.query(
      `INSERT INTO vouchers (company_id, voucher_number, voucher_type, voucher_date, total_amount, currency)
       VALUES ($1, $2, 'Purchase', $3, '110', 'USD') RETURNING id`,
      [ctx.companyId, next("PUR"), date]
    );
    await client.query(
      `INSERT INTO voucher_entries (voucher_id, ledger_account_id, debit_amount, credit_amount, narration)
       VALUES ($1, $2, '110', '0', 'goods'), ($1, $3, '0', '110', 'payable')`,
      [v.rows[0].id, expenseId, payableId]
    );
    return Number(v.rows[0].id);
  });
  const po = await pool.query(
    `INSERT INTO purchase_orders (company_id, po_number, container_id, supplier_id, currency, items_total,
       freight, surcharge, fumigation, document_charges, discount, other_charges, status, voucher_id)
     VALUES ($1, $2, $3, $4, 'USD', '100', '10', '0', '0', '0', '0', '0', 'Open', $5) RETURNING id`,
    [ctx.companyId, next("PO"), containerId, supplierId, voucherId]
  );
  await pool.query(
    `INSERT INTO po_line_items (po_id, stock_item_id, item_name, quantity, rate, line_total)
     VALUES ($1, $2, 'item', '10', '10', '100')`,
    [po.rows[0].id, ctx.stockItemIds[0]]
  );
  return { voucherId, poId: Number(po.rows[0].id) };
}

async function digest(voucherId: number): Promise<string> {
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const value = defined(
      await phase9PurchaseSnapshotTx(drizzle(client, { schema }), ctx.companyId, voucherId),
      "value"
    );
    await client.query("ROLLBACK");
    return value;
  } finally {
    client.release();
  }
}

function editEnvelope(voucherId: number, beforeSha256: string, items: Phase9PurchaseEditItem[], editedOn = today()) {
  return phase9PurchaseEditEnvelope({
    requestId: randomUUID(),
    companyId: ctx.companyId,
    actorUserId: ctx.userId,
    actorUsername: `${PREFIX}_testuser`,
    voucherId,
    beforeSha256,
    editedOn,
    purchase: { voucherDate: null, description: null, items },
  });
}

const line = (quantity: string, rate = "10"): Phase9PurchaseEditItem => ({
  stockItemId: ctx.stockItemIds[0],
  itemName: "item",
  quantity,
  rate,
});

function deliver(envelope: { requestId: string; voucherId: number }, override?: string) {
  return agent.post("/api/offline/pc-sync/operations").send({
    deviceId: DEVICE,
    operationId: envelope.requestId,
    kind: KIND,
    localRef: envelope.voucherId,
    capturedAt: new Date().toISOString(),
    envelope,
    ...(override ? { override } : {}),
  });
}

async function state(voucherId: number, poId: number) {
  const v = await pool.query(
    `SELECT v.total_amount::text AS total,
            (SELECT sum(debit_amount)::text FROM voucher_entries WHERE voucher_id = v.id) AS debit,
            (SELECT sum(credit_amount)::text FROM voucher_entries WHERE voucher_id = v.id) AS credit
       FROM vouchers v WHERE v.id = $1`,
    [voucherId]
  );
  const po = await pool.query("SELECT items_total::text AS items FROM purchase_orders WHERE id = $1", [poId]);
  return { ...v.rows[0], items: po.rows[0].items };
}

beforeAll(async () => {
  process.env.OFFLINE_PC_SYNC_ENABLED = "1";
  process.env.OFFLINE_BROWSER_SYNC_ENABLED = "1";
  ctx = await seedTestData(PREFIX);
  agent = request.agent(ctx.app);
  await agent.post("/api/auth/login").send({ username: `${PREFIX}_testuser`, password: "testpassword123" });
  await agent.post("/api/auth/set-company").send({ companyId: ctx.companyId });
  supplierId = Number(
    (
      await pool.query(
        `INSERT INTO suppliers (company_id, code, legal_name, email, active) VALUES ($1, $2, $3, '', true) RETURNING id`,
        [ctx.companyId, next("SUP"), `${PREFIX} Supplier`]
      )
    ).rows[0].id
  );
  expenseId = await account("Purchases", "Expense");
  payableId = await account("Payable", "Liability");
}, 120_000);

afterAll(async () => {
  delete process.env.OFFLINE_PC_SYNC_ENABLED;
  delete process.env.OFFLINE_BROWSER_SYNC_ENABLED;
  delete process.env.OFFLINE_PC_LOCAL_MODE;
  await pool.query("ALTER TABLE factory_edge_applied_events DISABLE TRIGGER USER");
  await pool.query("DELETE FROM factory_edge_applied_events WHERE site_id = $1::uuid", [DEVICE]);
  await pool.query("ALTER TABLE factory_edge_applied_events ENABLE TRIGGER USER");
  await cleanupTestData(PREFIX);
  closeTestServer();
}, 60_000);

describe("PC offline container purchase edits: in the cloud", () => {
  it("applies the edit once through the live code: order lines and total, balanced goods lines", async () => {
    const { voucherId, poId } = await purchase();
    const envelope = editEnvelope(voucherId, await digest(voucherId), [line("12")]);
    const first = await deliver(envelope);
    expect(first.status, JSON.stringify(first.body)).toBe(200);
    expect(await state(voucherId, poId)).toEqual({
      total: "130.00",
      debit: "130.00",
      credit: "130.00",
      items: "120.00",
    });
    expect((await deliver(envelope)).body).toMatchObject({ replayed: true, cloudRef: voucherId });
  });

  it("holds an edit of an order changed in the cloud until an approver lets the PC's edit win", async () => {
    const { voucherId, poId } = await purchase();
    const seen = await digest(voucherId);
    const live = await agent.patch(`/api/vouchers/${voucherId}/purchase`).send({ items: [line("11")] });
    expect(live.status, JSON.stringify(live.body)).toBe(200);
    const envelope = editEnvelope(voucherId, seen, [line("15")]);
    const held = await deliver(envelope);
    expect(held.status).toBe(409);
    expect(held.body).toMatchObject({ code: CHANGED, overridable: true });
    expect((await state(voucherId, poId)).items).toBe("110.00");
    const approved = await deliver(envelope, CHANGED);
    expect(approved.status, JSON.stringify(approved.body)).toBe(200);
    expect(await state(voucherId, poId)).toEqual({
      total: "160.00",
      debit: "160.00",
      credit: "160.00",
      items: "150.00",
    });
  });

  it("refuses a Manager's edit of a voucher dated another day than the edit", async () => {
    const { voucherId } = await purchase("2026-01-05");
    await pool.query("UPDATE user_company_roles SET role = 'Manager' WHERE user_id = $1 AND company_id = $2", [
      ctx.userId,
      ctx.companyId,
    ]);
    try {
      const res = await deliver(editEnvelope(voucherId, await digest(voucherId), [line("9")], "2026-01-06"));
      expect(res.status).toBe(409);
      expect(res.body).toMatchObject({ code: "PHASE9_ACTOR_ROLE_NOT_PERMITTED", overridable: false });
    } finally {
      await pool.query("UPDATE user_company_roles SET role = 'Admin' WHERE user_id = $1 AND company_id = $2", [
        ctx.userId,
        ctx.companyId,
      ]);
    }
  });

  it("holds an edit of a removed voucher, and refuses a voucher made on a PC in the evidence", async () => {
    const { voucherId } = await purchase();
    const seen = await digest(voucherId);
    await pool.query("UPDATE vouchers SET deleted_at = now() WHERE id = $1", [voucherId]);
    const held = await deliver(editEnvelope(voucherId, seen, [line("8")]));
    expect(held.status).toBe(409);
    expect(held.body).toMatchObject({ code: "PHASE9_PURCHASE_MISSING", overridable: false });
    expect(() => editEnvelope(1_000_000_005, seen, [line("8")])).toThrow("PHASE9_PURCHASE_EDIT_EVIDENCE_INVALID");
  });
});

describe("container purchase edit routes", () => {
  it("refuse every call without a session", async () => {
    for (const route of ["/api/vouchers/1/purchase", "/api/vouchers/1/adjustment"]) {
      const res = await request(ctx.app).patch(route).send({});
      expect(res.status, route).toBe(401);
    }
  });
});

describe("PC offline container purchase edits: on the PC", () => {
  let admin: Client;
  let local: Client;

  beforeAll(async () => {
    admin = new Client({ connectionString: process.env.DATABASE_URL, ssl: false });
    await admin.connect();
    await admin.query("DROP DATABASE IF EXISTS pcsync_local_purchase_edit_test WITH (FORCE)");
    await admin.query("CREATE DATABASE pcsync_local_purchase_edit_test");
    const url = databaseUrlFor(defined(process.env.DATABASE_URL, "DATABASE_URL"), "pcsync_local_purchase_edit_test");
    applyMigrations(url);
    local = new Client({ connectionString: url, ssl: false });
    await local.connect();
    await prepareLocalDatabase(local, defined(loadPcSyncPolicy().redact, "loadPcSyncPolicy().redact"));
    await local.query("INSERT INTO companies (id, code, name) VALUES (7, 'PC7', 'PC Company')");
  }, 120_000);

  afterAll(async () => {
    delete process.env.OFFLINE_PC_LOCAL_MODE;
    await local?.end().catch(() => undefined);
    await admin?.query("DROP DATABASE IF EXISTS pcsync_local_purchase_edit_test WITH (FORCE)").catch(() => undefined);
    await admin?.end().catch(() => undefined);
  });

  it("records the edit with the digest the cloud checks, and refuses a voucher made on the PC", async () => {
    await local.query("ALTER TABLE vouchers DISABLE TRIGGER USER");
    await local.query(
      `INSERT INTO vouchers (id, company_id, voucher_number, voucher_type, voucher_date, total_amount, currency)
       VALUES (601, 7, 'PUR-601', 'Purchase', CURRENT_DATE, 110, 'USD')`
    );
    await local.query("ALTER TABLE vouchers ENABLE TRIGGER USER");
    await local.query(
      "INSERT INTO suppliers (id, company_id, code, legal_name, email) VALUES (71, 7, 'S71', 'Supplier', '')"
    );
    await local.query(
      `INSERT INTO containers (id, company_id, container_number, supplier_id, status, import_date, items_total, charges_total, grand_total)
       VALUES (81, 7, 'C-81', 71, 'OTW', CURRENT_DATE, '100', '10', '110')`
    );
    await local.query(
      `INSERT INTO purchase_orders (id, company_id, po_number, container_id, supplier_id, currency, items_total, status, voucher_id)
       VALUES (61, 7, 'PO-61', 81, 71, 'USD', '100', 'Open', 601)`
    );
    const pcDb = drizzle(local, { schema });
    process.env.OFFLINE_PC_LOCAL_MODE = "entry";
    try {
      const expected = await pcDb.transaction(async (tx) => {
        const seen = await pcPurchaseEditSnapshotTx(tx, 7, 601);
        await capturePcPurchaseEditTx(tx, {
          companyId: 7,
          voucherId: 601,
          beforeSha256: seen,
          body: {
            voucherDate: undefined,
            description: undefined,
            items: [{ stockItemId: 4, itemName: "bale", quantity: 3, rate: "2.50" }],
          },
          actor: { userId: "pc-user", username: "pc.clerk" },
        });
        return seen;
      });
      const { rows } = await local.query("SELECT kind, local_ref, envelope FROM pc_local.outbox");
      expect(rows).toHaveLength(1);
      expect(rows[0]).toMatchObject({ kind: KIND, local_ref: 601 });
      expect(rows[0].envelope).toMatchObject({
        voucherId: 601,
        beforeSha256: expected,
        editedOn: today(),
        purchase: {
          voucherDate: null,
          description: null,
          items: [{ stockItemId: 4, itemName: "bale", quantity: "3", rate: "2.5" }],
        },
      });
      await expect(pcDb.transaction((t) => pcPurchaseEditSnapshotTx(t, 7, 1_000_000_009))).rejects.toThrow(
        "OFFLINE_PC_LOCAL_CHANGE_NOT_SUPPORTED"
      );
    } finally {
      delete process.env.OFFLINE_PC_LOCAL_MODE;
    }
  });
});
