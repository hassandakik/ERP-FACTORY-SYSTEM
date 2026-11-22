/**
 * Full offline mode (Phase D3): customers and suppliers removed on a PC offline.
 *
 * The PC records `customer.delete.v1` / `supplier.delete.v1` with the SHA-256 of
 * the record and its posted activity as it saw them. Proves: the delete applies
 * once through the live service (soft delete, a replay answers replayed); a
 * record edited or posted to in the cloud meanwhile is held until an approver
 * lets the delete through; a record already removed in the cloud is left as it
 * is; a customer created on the same PC is translated and removed; and the PC
 * records the delete with the digest the cloud checks.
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
  phase9CustomerDeleteEnvelope,
  phase9SupplierDeleteEnvelope,
} from "../server/edge/phase9PartyDeleteEnvelope.mjs";
import { phase9PartySnapshotTx, type PartyKind } from "../server/edge/phase9PartySnapshot";
import { capturePcPartyDeleteTx, pcPartyDeleteSnapshotTx } from "../server/offline/pcLocal/partyDeleteCapture";
import { loadPcSyncPolicy } from "../server/offline/pcSync/tablePolicy.mjs";
import { prepareLocalDatabase } from "../scripts/pc-sync/local/localStore.mjs";
import { applyMigrations, databaseUrlFor } from "./helpers/migrateDisposableDatabase.mjs";
import { cleanupTestData, closeTestServer, seedTestData, type TestContext } from "./setup";

const PREFIX = `pcpdel_${Date.now()}`;
const DEVICE = randomUUID();
const PC_KEY = randomUUID();
let ctx: TestContext;
let agent: ReturnType<typeof request.agent>;
const today = () => new Date().toISOString().slice(0, 10);

async function digest(kind: PartyKind, id: number) {
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const value = await phase9PartySnapshotTx(
      drizzle(client, { schema }) as unknown as DbTransaction,
      kind,
      ctx.companyId,
      id
    );
    await client.query("ROLLBACK");
    return value!;
  } finally {
    client.release();
  }
}

const base = (beforeSha256: string) => ({
  requestId: randomUUID(),
  companyId: ctx.companyId,
  actorUserId: ctx.userId,
  actorUsername: `${PREFIX}_testuser`,
  beforeSha256,
});

function deliver(
  envelope: { kind: string; requestId: string; customerId?: number; supplierId?: number; localCustomerId?: number },
  override?: string
) {
  return agent.post("/api/offline/pc-sync/operations").send({
    deviceId: DEVICE,
    pcKey: PC_KEY,
    operationId: envelope.requestId,
    kind: envelope.kind,
    localRef: envelope.customerId ?? envelope.supplierId ?? envelope.localCustomerId,
    capturedAt: new Date().toISOString(),
    envelope,
    ...(override ? { override } : {}),
  });
}

async function removedAt(table: "customers" | "suppliers", id: number) {
  const { rows } =
    table === "customers"
      ? await pool.query("SELECT deleted_at FROM customers WHERE id = $1", [id])
      : await pool.query("SELECT deleted_at FROM suppliers WHERE id = $1", [id]);
  return rows[0].deleted_at;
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

describe("PC offline customer and supplier deletes: in the cloud", () => {
  it("removes a customer and a supplier once through the live service", async () => {
    const customerId = Number(
      (await agent.post("/api/customers").send({ legalName: `${PREFIX} Old Customer` })).body.id
    );
    const c = phase9CustomerDeleteEnvelope({ ...base(await digest("customer", customerId)), customerId });
    const first = await deliver(c);
    expect(first.status, JSON.stringify(first.body)).toBe(200);
    expect(await removedAt("customers", customerId)).not.toBeNull();
    expect((await deliver(c)).body).toMatchObject({ replayed: true, cloudRef: customerId });

    const supplierId = Number(
      (await agent.post("/api/suppliers").send({ legalName: `${PREFIX} Old Supplier` })).body.id
    );
    const s = phase9SupplierDeleteEnvelope({ ...base(await digest("supplier", supplierId)), supplierId });
    expect((await deliver(s)).status).toBe(200);
    expect(await removedAt("suppliers", supplierId)).not.toBeNull();
  });

  it("holds a delete of a customer posted to in the cloud until an approver lets it through", async () => {
    const customerId = Number(
      (await agent.post("/api/customers").send({ legalName: `${PREFIX} Busy Customer` })).body.id
    );
    const seen = await digest("customer", customerId);
    const { rows } = await pool.query("SELECT ledger_account_id FROM customers WHERE id = $1", [customerId]);
    const sale = await agent.post("/api/vouchers/journal").send({
      voucherDate: today(),
      notes: PREFIX,
      currency: "USD",
      entries: [
        { type: "DR", accountType: "customer", accountId: customerId, amount: "9.00", narration: null },
        { type: "CR", accountType: "ledger", accountId: ctx.salesAccountId, amount: "9.00", narration: null },
      ],
    });
    expect(sale.status, JSON.stringify(sale.body)).toBe(200);
    expect(rows[0].ledger_account_id).toBeTruthy();
    const envelope = phase9CustomerDeleteEnvelope({ ...base(seen), customerId });
    const held = await deliver(envelope);
    expect(held.status).toBe(409);
    expect(held.body).toMatchObject({ code: "PHASE9_CUSTOMER_DELETE_CHANGED", overridable: true });
    expect(await removedAt("customers", customerId)).toBeNull();
    expect((await deliver(envelope, "PHASE9_CUSTOMER_DELETE_CHANGED")).status).toBe(200);
    expect(await removedAt("customers", customerId)).not.toBeNull();
  });

  it("holds a delete of a supplier edited in the cloud, and leaves one already removed as it is", async () => {
    const supplierId = Number(
      (await agent.post("/api/suppliers").send({ legalName: `${PREFIX} Edited Supplier` })).body.id
    );
    const seen = await digest("supplier", supplierId);
    expect((await agent.patch(`/api/suppliers/${supplierId}`).send({ phone: "0977 1" })).status).toBe(200);
    const held = await deliver(phase9SupplierDeleteEnvelope({ ...base(seen), supplierId }));
    expect(held.body).toMatchObject({ code: "PHASE9_SUPPLIER_DELETE_CHANGED", overridable: true });

    const goneId = Number((await agent.post("/api/suppliers").send({ legalName: `${PREFIX} Gone Supplier` })).body.id);
    const goneSeen = await digest("supplier", goneId);
    expect((await agent.delete(`/api/suppliers/${goneId}`)).status).toBe(204);
    const res = await deliver(phase9SupplierDeleteEnvelope({ ...base(goneSeen), supplierId: goneId }));
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ outcome: "already-present", cloudRef: goneId });
  });

  it("translates and removes a customer created on the same PC", async () => {
    const localId = 1_000_003_001;
    const created = phase9CustomerCreateEnvelope({
      requestId: randomUUID(),
      companyId: ctx.companyId,
      actorUserId: ctx.userId,
      actorUsername: `${PREFIX}_testuser`,
      businessDate: today(),
      localCustomerId: localId,
      localLedgerAccountId: null,
      customer: {
        legalName: `${PREFIX} Made Then Removed`,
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
    const cloudId = Number(made.body.cloudRef);
    const removed = await deliver(
      phase9CustomerDeleteEnvelope({ ...base(await digest("customer", cloudId)), customerId: localId })
    );
    expect(removed.status, JSON.stringify(removed.body)).toBe(200);
    expect(removed.body.cloudRef).toBe(cloudId);
    expect(await removedAt("customers", cloudId)).not.toBeNull();
  });
});

describe("PC offline customer and supplier deletes: on the PC", () => {
  let admin: Client;
  let local: Client;

  beforeAll(async () => {
    admin = new Client({ connectionString: process.env.DATABASE_URL, ssl: false });
    await admin.connect();
    await admin.query("DROP DATABASE IF EXISTS pcsync_local_party_delete_test WITH (FORCE)");
    await admin.query("CREATE DATABASE pcsync_local_party_delete_test");
    const url = databaseUrlFor(process.env.DATABASE_URL!, "pcsync_local_party_delete_test");
    applyMigrations(url);
    local = new Client({ connectionString: url, ssl: false });
    await local.connect();
    await prepareLocalDatabase(local, loadPcSyncPolicy().redact);
    await local.query("INSERT INTO companies (id, code, name) VALUES (7, 'PC7', 'PC Company')");
  }, 120_000);

  afterAll(async () => {
    delete process.env.OFFLINE_PC_LOCAL_MODE;
    await local?.end().catch(() => undefined);
    await admin?.query("DROP DATABASE IF EXISTS pcsync_local_party_delete_test WITH (FORCE)").catch(() => undefined);
    await admin?.end().catch(() => undefined);
  });

  it("records the delete with the digest the cloud checks", async () => {
    await local.query(
      "INSERT INTO suppliers (id, company_id, code, legal_name, email) VALUES (81, 7, 'S81', 'Supplier', '')"
    );
    const pcDb = drizzle(local, { schema });
    process.env.OFFLINE_PC_LOCAL_MODE = "entry";
    try {
      const expected = await pcDb.transaction(async (t) => {
        const tx = t as unknown as DbTransaction;
        const seen = await pcPartyDeleteSnapshotTx(tx, "supplier", 7, 81);
        await capturePcPartyDeleteTx(tx, "supplier", {
          companyId: 7,
          id: 81,
          beforeSha256: seen,
          actor: { userId: "pc-user", username: "pc.clerk" },
        });
        return seen;
      });
      const { rows } = await local.query("SELECT kind, local_ref, envelope FROM pc_local.outbox");
      expect(rows).toHaveLength(1);
      expect(rows[0]).toMatchObject({ kind: "supplier.delete.v1", local_ref: 81 });
      expect(rows[0].envelope).toMatchObject({ supplierId: 81, beforeSha256: expected });
      await expect(
        pcDb.transaction((t) => pcPartyDeleteSnapshotTx(t as unknown as DbTransaction, "customer", 7, 999))
      ).rejects.toThrow("OFFLINE_PC_LOCAL_CHANGE_NOT_SUPPORTED");
    } finally {
      delete process.env.OFFLINE_PC_LOCAL_MODE;
    }
  });
});
