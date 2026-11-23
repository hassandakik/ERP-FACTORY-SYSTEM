/**
 * Full offline mode (Phase C2): customers edited on a PC while offline.
 *
 * The PC records `customer.update.v1` in the edit's own transaction, carrying
 * each changed field's value before and after. Proves: the edit is applied once
 * through the live service (a replay answers replayed, an audit row is
 * written); a field the cloud changed meanwhile is a clash, held with the
 * cloud's version kept until an approver lets the PC's value win (owner
 * decision); a cloud change to another field is kept; a cloud already at the
 * PC's value is left alone; an edit of a customer created on the same PC is
 * translated to the cloud's customer; an edit of a removed customer is held;
 * the evidence refuses openings, empty and no-op changes; and on the PC the
 * edit is recorded in its own transaction while an opening edit is refused.
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { randomUUID } from "node:crypto";
import request from "supertest";
import { Client } from "pg";
import { drizzle } from "drizzle-orm/node-postgres";
import * as schema from "@shared/schema";
import { pool, type DbTransaction } from "../server/db";
import { phase9CustomerCreateEnvelope } from "../server/edge/phase9CustomerCreateEnvelope.mjs";
import {
  phase9CustomerUpdateEnvelope,
  type Phase9CustomerUpdateEvidence,
} from "../server/edge/phase9CustomerUpdateEnvelope.mjs";
import { createCustomerTx, updateCustomerTx } from "../server/routes/customers/customerService";
import { capturePcCustomerUpdateTx } from "../server/routes/customers/customerPcCapture";
import { loadPcSyncPolicy } from "../server/offline/pcSync/tablePolicy.mjs";
import { prepareLocalDatabase } from "../scripts/pc-sync/local/localStore.mjs";
import { applyMigrations, databaseUrlFor } from "./helpers/migrateDisposableDatabase.mjs";
import { cleanupTestData, closeTestServer, seedTestData, type TestContext } from "./setup";

const PREFIX = `pccedit_${Date.now()}`;
const DEVICE = randomUUID();
const PC_KEY = randomUUID();
const KIND = "customer.update.v1";
const CLASH = "PHASE9_CUSTOMER_EDIT_CLASH";
let ctx: TestContext;
let agent: ReturnType<typeof request.agent>;
let localId = 1_000_000_500;

const today = () => new Date().toISOString().slice(0, 10);

function editEnvelope(customerId: number, changes: Phase9CustomerUpdateEvidence["changes"]) {
  return phase9CustomerUpdateEnvelope({
    requestId: randomUUID(),
    companyId: ctx.companyId,
    actorUserId: ctx.userId,
    actorUsername: `${PREFIX}_testuser`,
    businessDate: today(),
    customerId,
    changes,
  });
}

function deliver(
  envelope: { kind: string; requestId: string; customerId?: number; localCustomerId?: number },
  override?: string
) {
  return agent.post("/api/offline/pc-sync/operations").send({
    deviceId: DEVICE,
    pcKey: PC_KEY,
    operationId: envelope.requestId,
    kind: envelope.kind,
    localRef: envelope.customerId ?? envelope.localCustomerId,
    capturedAt: new Date().toISOString(),
    envelope,
    ...(override ? { override } : {}),
  });
}

async function cloudCustomer(legalName: string, phone: string | null = null) {
  const res = await agent.post("/api/customers").send({ legalName, phone });
  expect(res.status, JSON.stringify(res.body)).toBe(201);
  return Number(res.body.id);
}

async function row(id: number) {
  const { rows } = await pool.query("SELECT legal_name, phone, active, deleted_at FROM customers WHERE id = $1", [id]);
  return rows[0];
}

beforeAll(async () => {
  process.env.OFFLINE_PC_SYNC_ENABLED = "1";
  process.env.OFFLINE_BROWSER_SYNC_ENABLED = "1";
  ctx = await seedTestData(PREFIX);
  agent = request.agent(ctx.app);
  await agent.post("/api/auth/login").send({ username: `${PREFIX}_testuser`, password: "testpassword123" });
  await agent.post("/api/auth/set-company").send({ companyId: ctx.companyId });
}, 120_000);

afterAll(async () => {
  delete process.env.OFFLINE_PC_SYNC_ENABLED;
  delete process.env.OFFLINE_BROWSER_SYNC_ENABLED;
  delete process.env.OFFLINE_PC_LOCAL_MODE;
  await pool.query("ALTER TABLE factory_edge_applied_events DISABLE TRIGGER USER");
  await pool.query("DELETE FROM factory_edge_applied_events WHERE site_id = $1::uuid", [DEVICE]);
  await pool.query("ALTER TABLE factory_edge_applied_events ENABLE TRIGGER USER");
  await pool.query("ALTER TABLE factory_edge_pc_record_map DISABLE TRIGGER USER");
  await pool.query("DELETE FROM factory_edge_pc_record_map WHERE site_id = $1::uuid", [PC_KEY]);
  await pool.query("ALTER TABLE factory_edge_pc_record_map ENABLE TRIGGER USER");
  await cleanupTestData(PREFIX);
  closeTestServer();
}, 60_000);

describe("PC offline customer edits: in the cloud", () => {
  it("applies a PC's edit once through the live service, with its audit row", async () => {
    const id = await cloudCustomer(`${PREFIX} Lusaka Traders`, "0977 100 100");
    const envelope = editEnvelope(id, { phone: { before: "0977 100 100", after: "0977 200 200" } });
    const first = await deliver(envelope);
    expect(first.status, JSON.stringify(first.body)).toBe(200);
    expect(first.body).toMatchObject({ outcome: "cloud-applied", cloudRef: id });
    expect((await deliver(envelope)).body).toMatchObject({ replayed: true, cloudRef: id });
    expect((await row(id)).phone).toBe("0977 200 200");
    const audit = await pool.query(
      "SELECT 1 FROM audit_log WHERE table_name = 'customers' AND record_id = $1 AND action = 'update'",
      [id]
    );
    expect(audit.rowCount).toBe(1);
  });

  it("holds an edit of a field the cloud changed meanwhile until an approver lets the PC's value win", async () => {
    const id = await cloudCustomer(`${PREFIX} Kitwe Supplies`, "0966 000 001");
    expect((await agent.put(`/api/customers/${id}`).send({ phone: "0966 000 002" })).status).toBe(200);
    const envelope = editEnvelope(id, { phone: { before: "0966 000 001", after: "0966 000 003" } });
    const held = await deliver(envelope);
    expect(held.status).toBe(409);
    expect(held.body).toMatchObject({ code: CLASH, overridable: true });
    expect(held.body.detail.clashes).toEqual([
      { field: "phone", before: "0966 000 001", pc: "0966 000 003", cloud: "0966 000 002" },
    ]);
    expect((await row(id)).phone).toBe("0966 000 002");

    const approved = await deliver(envelope, CLASH);
    expect(approved.status, JSON.stringify(approved.body)).toBe(200);
    expect((await row(id)).phone).toBe("0966 000 003");
  });

  it("keeps a cloud change to another field, and leaves a field already at the PC's value", async () => {
    const id = await cloudCustomer(`${PREFIX} Ndola Mart`, "0955 000 001");
    expect((await agent.put(`/api/customers/${id}`).send({ legalName: `${PREFIX} Ndola Mart Ltd` })).status).toBe(200);
    const phone = await deliver(editEnvelope(id, { phone: { before: "0955 000 001", after: "0955 000 009" } }));
    expect(phone.status, JSON.stringify(phone.body)).toBe(200);
    expect(await row(id)).toMatchObject({ legal_name: `${PREFIX} Ndola Mart Ltd`, phone: "0955 000 009" });

    const same = await deliver(editEnvelope(id, { phone: { before: "0955 000 001", after: "0955 000 009" } }));
    expect(same.status).toBe(200);
    expect(same.body).toMatchObject({ outcome: "already-present", cloudRef: id });
  });

  it("translates an edit of a customer created on the same PC to the cloud's customer", async () => {
    localId += 2;
    const created = phase9CustomerCreateEnvelope({
      requestId: randomUUID(),
      companyId: ctx.companyId,
      actorUserId: ctx.userId,
      actorUsername: `${PREFIX}_testuser`,
      businessDate: today(),
      localCustomerId: localId,
      localLedgerAccountId: localId + 1,
      customer: {
        legalName: `${PREFIX} Made On The PC`,
        phone: null,
        openingBalance: "0",
        openingBalanceSide: "Dr",
        active: true,
        statementNote: null,
        paymentTermsDays: null,
        ledgerAccountId: null,
      },
    });
    const made = await deliver(created);
    expect(made.status, JSON.stringify(made.body)).toBe(200);
    const edit = await deliver(
      editEnvelope(localId, {
        statementNote: { before: null, after: "Pays on Fridays" },
        active: { before: true, after: false },
      })
    );
    expect(edit.status, JSON.stringify(edit.body)).toBe(200);
    expect(edit.body.cloudRef).toBe(Number(made.body.cloudRef));
    const { rows } = await pool.query("SELECT statement_note, active FROM customers WHERE id = $1", [
      made.body.cloudRef,
    ]);
    expect(rows[0]).toEqual({ statement_note: "Pays on Fridays", active: false });
  });

  it("holds an edit of a customer removed in the cloud", async () => {
    const id = await cloudCustomer(`${PREFIX} Gone Ltd`);
    expect((await agent.delete(`/api/customers/${id}`)).status).toBe(204);
    const held = await deliver(editEnvelope(id, { phone: { before: null, after: "0977 999 999" } }));
    expect(held.status).toBe(409);
    expect(held.body).toMatchObject({ code: "PHASE9_CUSTOMER_EDIT_TARGET_GONE", overridable: false });
  });

  it("refuses openings, empty changes and no-op changes in the evidence, and the envelope on the browser route", async () => {
    expect(() => editEnvelope(5, {})).toThrow("PHASE9_CUSTOMER_UPDATE_EVIDENCE_INVALID");
    expect(() => editEnvelope(5, { phone: { before: "1", after: "1" } })).toThrow(
      "PHASE9_CUSTOMER_UPDATE_EVIDENCE_INVALID"
    );
    expect(() =>
      editEnvelope(5, {
        openingBalance: { before: "0", after: "10" },
      } as unknown as Phase9CustomerUpdateEvidence["changes"])
    ).toThrow("PHASE9_CUSTOMER_UPDATE_EVIDENCE_INVALID");
    const envelope = editEnvelope(5, { phone: { before: null, after: "1" } });
    const res = await agent.post("/api/offline/browser-sync/operations").send({
      deviceId: DEVICE,
      operationId: envelope.requestId,
      kind: KIND,
      localRef: 5,
      capturedAt: new Date().toISOString(),
      envelope,
    });
    expect(res.status).toBeGreaterThanOrEqual(400);
    expect(res.status).toBeLessThan(500);
  });
});

describe("PC offline customer edits: on the PC", () => {
  let admin: Client;
  let local: Client;

  beforeAll(async () => {
    admin = new Client({ connectionString: process.env.DATABASE_URL, ssl: false });
    await admin.connect();
    await admin.query("DROP DATABASE IF EXISTS pcsync_local_customer_edit_test WITH (FORCE)");
    await admin.query("CREATE DATABASE pcsync_local_customer_edit_test");
    const url = databaseUrlFor(process.env.DATABASE_URL!, "pcsync_local_customer_edit_test");
    applyMigrations(url);
    local = new Client({ connectionString: url, ssl: false });
    await local.connect();
    await prepareLocalDatabase(local, loadPcSyncPolicy().redact);
    await local.query("INSERT INTO companies (id, code, name) VALUES (7, 'PC7', 'PC Company')");
  }, 120_000);

  afterAll(async () => {
    delete process.env.OFFLINE_PC_LOCAL_MODE;
    await local?.end().catch(() => undefined);
    await admin?.query("DROP DATABASE IF EXISTS pcsync_local_customer_edit_test WITH (FORCE)").catch(() => undefined);
    await admin?.end().catch(() => undefined);
  });

  it("records the changed fields with their before values, and refuses an opening edit", async () => {
    const pcDb = drizzle(local, { schema });
    const actor = { userId: "pc-user", username: "pc.clerk" };
    // A customer the PC copied from the cloud (a cloud id).
    const customer = await pcDb.transaction((tx) =>
      createCustomerTx(tx as unknown as DbTransaction, 7, { legalName: "Copied Customer", phone: "0977 1" }, actor)
    );
    await local.query("DELETE FROM pc_local.outbox");
    const edit = (patch: Record<string, unknown>) =>
      pcDb.transaction(async (tx) => {
        const { before, row } = await updateCustomerTx(tx as unknown as DbTransaction, customer.id, 7, patch, actor);
        await capturePcCustomerUpdateTx(tx as unknown as DbTransaction, before, row, patch, actor);
      });
    process.env.OFFLINE_PC_LOCAL_MODE = "entry";
    try {
      await edit({ phone: "0977 2", legalName: "Copied Customer" });
      const { rows } = await local.query("SELECT kind, status, local_ref, envelope FROM pc_local.outbox");
      expect(rows).toHaveLength(1);
      expect(rows[0]).toMatchObject({ kind: KIND, status: "pending", local_ref: customer.id });
      expect(rows[0].envelope).toMatchObject({
        customerId: customer.id,
        actorUsername: "pc.clerk",
        changes: { phone: { before: "0977 1", after: "0977 2" } },
      });

      await expect(edit({ openingBalance: "50" })).rejects.toThrow("OFFLINE_PC_LOCAL_CHANGE_NOT_SUPPORTED");
      const kept = await local.query("SELECT opening_balance FROM customers WHERE id = $1", [customer.id]);
      expect(Number(kept.rows[0].opening_balance)).toBe(0);
      expect((await local.query("SELECT 1 FROM pc_local.outbox")).rowCount).toBe(1);
    } finally {
      delete process.env.OFFLINE_PC_LOCAL_MODE;
    }
  });
});
