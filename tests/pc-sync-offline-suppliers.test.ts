/**
 * Full offline mode (Phase C3): suppliers created and edited on a PC offline.
 *
 * Proves: a supplier is created once in the cloud (a replay answers replayed),
 * its local id is mapped, its code kept when free and derived from the name
 * when taken; a Purchase voucher naming the PC's supplier posts against the
 * cloud's; a look-alike is held until an approver creates it as new or approves
 * it as the existing supplier (refused while it carries an opening balance); an
 * edit applies, a clash is held with the cloud kept until approved, and an edit
 * of a removed supplier is held; the evidence refuses bad input; and on the PC
 * the create and edit are recorded in their own transactions, a stock group or
 * code edit is refused, and discarding a held supplier refuses the entries
 * naming it.
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { randomUUID } from "node:crypto";
import request from "supertest";
import { Client } from "pg";
import { drizzle } from "drizzle-orm/node-postgres";
import * as schema from "@shared/schema";
import { pool, type DbTransaction } from "../server/db";
import {
  phase9SupplierCreateEnvelope,
  phase9SupplierUpdateEnvelope,
  type Phase9SupplierFields,
  type Phase9SupplierUpdateEvidence,
} from "../server/edge/supplierEnvelope.mjs";
import { createSupplierTx, updateSupplierTx } from "../server/routes/suppliers/supplierService";
import { capturePcSupplierCreateTx, capturePcSupplierUpdateTx } from "../server/services/suppliers/supplierPcCapture";
import { resolveConflict } from "../scripts/pc-sync/local/outbox.mjs";
import { loadPcSyncPolicy } from "../server/offline/pcSync/tablePolicy.mjs";
import { prepareLocalDatabase } from "../scripts/pc-sync/local/localStore.mjs";
import { applyMigrations, databaseUrlFor } from "./helpers/migrateDisposableDatabase.mjs";
import { cleanupTestData, closeTestServer, seedTestData, type TestContext } from "./setup";
import { defined } from "@shared/defined";

const PREFIX = `pcsupp_${Date.now()}`;
const DEVICE = randomUUID();
const PC_KEY = randomUUID();
const DUPLICATE = "PHASE9_SUPPLIER_POSSIBLE_DUPLICATE";
const CLASH = "PHASE9_SUPPLIER_EDIT_CLASH";
let ctx: TestContext;
let agent: ReturnType<typeof request.agent>;
let localId = 1_000_000_700;

const today = () => new Date().toISOString().slice(0, 10);
const actor = () => ({
  requestId: randomUUID(),
  companyId: ctx.companyId,
  actorUserId: ctx.userId,
  actorUsername: `${PREFIX}_testuser`,
  businessDate: today(),
});

function supplierEnvelope(legalName: string, extra: Partial<Phase9SupplierFields> = {}) {
  localId += 1;
  return phase9SupplierCreateEnvelope({
    ...actor(),
    localSupplierId: localId,
    supplier: {
      legalName,
      code: null,
      email: null,
      phone: null,
      address: null,
      taxId: null,
      paymentTerms: null,
      openingBalance: "0",
      active: true,
      ...extra,
    },
  });
}

const editEnvelope = (supplierId: number, changes: Phase9SupplierUpdateEvidence["changes"]) =>
  phase9SupplierUpdateEnvelope({ ...actor(), supplierId, changes });

function deliver(
  envelope: { kind: string; requestId: string; supplierId?: number; localSupplierId?: number },
  override?: string,
  extra: { mergeInto?: number } = {}
) {
  return agent.post("/api/offline/pc-sync/operations").send({
    deviceId: DEVICE,
    pcKey: PC_KEY,
    operationId: envelope.requestId,
    kind: envelope.kind,
    localRef: envelope.supplierId ?? envelope.localSupplierId,
    capturedAt: new Date().toISOString(),
    envelope,
    ...(override ? { override } : {}),
    ...extra,
  });
}

async function mapped(localSupplier: number) {
  const { rows } = await pool.query(
    "SELECT cloud_id FROM factory_edge_pc_record_map WHERE site_id = $1::uuid AND record_type = 'supplier' AND local_id = $2",
    [PC_KEY, localSupplier]
  );
  return rows.map((r) => Number(r.cloud_id));
}

async function supplier(id: number) {
  const { rows } = await pool.query("SELECT code, legal_name, phone, email, deleted_at FROM suppliers WHERE id = $1", [
    id,
  ]);
  return rows[0];
}

async function cloudSupplier(legalName: string, extra: Record<string, unknown> = {}) {
  const res = await agent.post("/api/suppliers").send({ legalName, ...extra });
  expect(res.status, JSON.stringify(res.body)).toBe(201);
  return Number(res.body.id);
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

describe("PC offline suppliers: in the cloud", () => {
  it("creates the supplier once, maps its local id, and posts a later voucher against the cloud's", async () => {
    const envelope = supplierEnvelope(`${PREFIX} Copperbelt Bales`, { code: "CBB01", phone: "0977 555 001" });
    const first = await deliver(envelope);
    expect(first.status, JSON.stringify(first.body)).toBe(200);
    expect((await deliver(envelope)).body).toMatchObject({ replayed: true, cloudRef: first.body.cloudRef });
    const cloudId = Number(first.body.cloudRef);
    expect(await mapped(envelope.localSupplierId)).toEqual([cloudId]);
    expect(await supplier(cloudId)).toMatchObject({ code: "CBB01", legal_name: envelope.supplier.legalName });

    const purchase = await agent.post("/api/offline/pc-sync/operations").send({
      deviceId: DEVICE,
      pcKey: PC_KEY,
      operationId: randomUUID(),
      kind: "voucher.purchase.v1",
      localRef: (localId += 1) + 50,
      capturedAt: new Date().toISOString(),
      input: {
        clientRequestId: randomUUID(),
        voucher: { voucherType: "Purchase", voucherDate: today(), description: PREFIX },
        entries: [
          { ledgerAccountId: ctx.cashAccountId, debitAmount: "40.00", creditAmount: "0" },
          {
            supplierId: envelope.localSupplierId,
            debitAmount: "0",
            creditAmount: "40.00",
          },
        ],
      },
    });
    expect(purchase.status, JSON.stringify(purchase.body)).toBe(200);
    const lines = await pool.query(
      "SELECT supplier_id FROM voucher_entries WHERE voucher_id = $1 AND credit_amount > 0",
      [Number(purchase.body.cloudRef)]
    );
    expect(lines.rows.map((r) => Number(r.supplier_id))).toEqual([cloudId]);
  });

  it("derives a code from the name when the PC's code is already used in the cloud", async () => {
    await cloudSupplier(`${PREFIX} Code Holder`, { code: "TAKEN1" });
    const envelope = supplierEnvelope(`${PREFIX} Kafue Fibre`, { code: "TAKEN1" });
    const res = await deliver(envelope);
    expect(res.status, JSON.stringify(res.body)).toBe(200);
    const code = (await supplier(Number(res.body.cloudRef))).code;
    expect(code).not.toBe("TAKEN1");
    expect(code.length).toBeGreaterThan(0);
  });

  it("holds a look-alike until an approver creates it as new or approves it as the existing supplier", async () => {
    const existing = await cloudSupplier(`${PREFIX} Mansa Cotton`, { phone: "0966 444 222" });
    const asNew = supplierEnvelope(`${PREFIX} MANSA COTTON`);
    const held = await deliver(asNew);
    expect(held.status).toBe(409);
    expect(held.body).toMatchObject({ code: DUPLICATE, overridable: true });
    expect(held.body.detail.candidates).toEqual(
      expect.arrayContaining([expect.objectContaining({ supplierId: existing })])
    );
    const created = await deliver(asNew, DUPLICATE);
    expect(created.status, JSON.stringify(created.body)).toBe(200);
    expect(Number(created.body.cloudRef)).not.toBe(existing);

    const samePhone = supplierEnvelope(`${PREFIX} Other Name`, { phone: "+260 966 444 222" });
    expect((await deliver(samePhone)).body).toMatchObject({ code: DUPLICATE });
    const merged = await deliver(samePhone, DUPLICATE, { mergeInto: existing });
    expect(merged.status, JSON.stringify(merged.body)).toBe(200);
    expect(merged.body).toMatchObject({ outcome: "already-present", cloudRef: existing });
    expect(await mapped(samePhone.localSupplierId)).toEqual([existing]);

    const withOpening = supplierEnvelope(`${PREFIX} Mansa Cotton`, { openingBalance: "75.00" });
    const refused = await deliver(withOpening, DUPLICATE, { mergeInto: existing });
    expect(refused.body).toMatchObject({ code: "PHASE9_SUPPLIER_MERGE_OPENING_BALANCE", overridable: false });
    expect(await mapped(withOpening.localSupplierId)).toEqual([]);
  });

  it("applies an edit, holds a clash with the cloud kept until approved, and holds an edit of a removed supplier", async () => {
    const id = await cloudSupplier(`${PREFIX} Chipata Agro`, { phone: "0977 300 001" });
    const edit = await deliver(editEnvelope(id, { phone: { before: "0977 300 001", after: "0977 300 002" } }));
    expect(edit.status, JSON.stringify(edit.body)).toBe(200);
    expect((await supplier(id)).phone).toBe("0977 300 002");

    expect((await agent.patch(`/api/suppliers/${id}`).send({ email: "cloud@example.com" })).status).toBe(200);
    const clash = editEnvelope(id, { email: { before: null, after: "pc@example.com" } });
    const held = await deliver(clash);
    expect(held.status).toBe(409);
    expect(held.body).toMatchObject({ code: CLASH, overridable: true });
    expect(held.body.detail.clashes).toEqual([
      { field: "email", before: null, pc: "pc@example.com", cloud: "cloud@example.com" },
    ]);
    expect((await supplier(id)).email).toBe("cloud@example.com");
    expect((await deliver(clash, CLASH)).status).toBe(200);
    expect((await supplier(id)).email).toBe("pc@example.com");

    const goneId = await cloudSupplier(`${PREFIX} Gone Supplies`);
    expect((await agent.delete(`/api/suppliers/${goneId}`)).status).toBe(204);
    const gone = await deliver(editEnvelope(goneId, { taxId: { before: null, after: "TPIN-1" } }));
    expect(gone.body).toMatchObject({ code: "PHASE9_SUPPLIER_EDIT_TARGET_GONE", overridable: false });
  });

  it("refuses bad evidence", () => {
    expect(() => supplierEnvelope(`${PREFIX} Bad`, { openingBalance: "-5" })).toThrow(
      "PHASE9_SUPPLIER_CREATE_EVIDENCE_INVALID"
    );
    expect(() => editEnvelope(5, {})).toThrow("PHASE9_SUPPLIER_UPDATE_EVIDENCE_INVALID");
    expect(() =>
      editEnvelope(5, { code: { before: "A", after: "B" } } as Phase9SupplierUpdateEvidence["changes"])
    ).toThrow("PHASE9_SUPPLIER_UPDATE_EVIDENCE_INVALID");
  });
});

describe("PC offline suppliers: on the PC", () => {
  let admin: Client;
  let local: Client;

  beforeAll(async () => {
    admin = new Client({ connectionString: process.env.DATABASE_URL, ssl: false });
    await admin.connect();
    await admin.query("DROP DATABASE IF EXISTS pcsync_local_supplier_test WITH (FORCE)");
    await admin.query("CREATE DATABASE pcsync_local_supplier_test");
    const url = databaseUrlFor(defined(process.env.DATABASE_URL, "DATABASE_URL"), "pcsync_local_supplier_test");
    applyMigrations(url);
    local = new Client({ connectionString: url, ssl: false });
    await local.connect();
    await prepareLocalDatabase(local, defined(loadPcSyncPolicy().redact, "loadPcSyncPolicy().redact"));
    await local.query("INSERT INTO companies (id, code, name) VALUES (7, 'PC7', 'PC Company')");
  }, 120_000);

  afterAll(async () => {
    delete process.env.OFFLINE_PC_LOCAL_MODE;
    await local?.end().catch(() => undefined);
    await admin?.query("DROP DATABASE IF EXISTS pcsync_local_supplier_test WITH (FORCE)").catch(() => undefined);
    await admin?.end().catch(() => undefined);
  });

  it("records a create and an edit in their own transactions, and refuses a stock group or code edit", async () => {
    const pcDb = drizzle(local, { schema });
    const pcActor = { userId: "pc-user", username: "pc.clerk" };
    const tx = (run: (t: DbTransaction) => Promise<unknown>) => pcDb.transaction((t) => run(t));
    process.env.OFFLINE_PC_LOCAL_MODE = "entry";
    try {
      const created = (await tx(async (t) => {
        const input = { legalName: "Lundazi Growers", phone: "0977 7" };
        const row = await createSupplierTx(t, 7, input, pcActor);
        await capturePcSupplierCreateTx(t, row, input, pcActor);
        return row;
      })) as { id: number; code: string };
      expect(created.id).toBeGreaterThanOrEqual(1_000_000_000);
      const first = await local.query("SELECT kind, local_ref, envelope FROM pc_local.outbox ORDER BY id");
      expect(first.rows).toHaveLength(1);
      expect(first.rows[0]).toMatchObject({ kind: "supplier.create.v1", local_ref: created.id });
      expect(first.rows[0].envelope).toMatchObject({
        localSupplierId: created.id,
        supplier: { legalName: "Lundazi Growers", code: created.code, phone: "0977 7", email: null },
      });

      await tx(async (t) => {
        const patch = { phone: "0977 8" };
        const { before, row } = await updateSupplierTx(t, created.id, 7, patch, pcActor);
        await capturePcSupplierUpdateTx(t, before, row, patch, pcActor);
      });
      const second = await local.query("SELECT envelope FROM pc_local.outbox ORDER BY id DESC LIMIT 1");
      expect(second.rows[0].envelope).toMatchObject({
        kind: "supplier.update.v1",
        supplierId: created.id,
        changes: { phone: { before: "0977 7", after: "0977 8" } },
      });

      await expect(
        tx(async (t) => {
          const patch = { code: "NEWCODE" };
          const { before, row } = await updateSupplierTx(t, created.id, 7, patch, pcActor);
          await capturePcSupplierUpdateTx(t, before, row, patch, pcActor);
        })
      ).rejects.toThrow("OFFLINE_PC_LOCAL_CHANGE_NOT_SUPPORTED");
      await expect(
        tx(async (t) => {
          const input = { legalName: "Grouped Supplier", stockGroupId: 3 };
          const row = await createSupplierTx(t, 7, { legalName: "Grouped Supplier" }, pcActor);
          await capturePcSupplierCreateTx(t, row, input, pcActor);
        })
      ).rejects.toThrow("OFFLINE_PC_LOCAL_CHANGE_NOT_SUPPORTED");
      expect((await local.query("SELECT 1 FROM pc_local.outbox")).rowCount).toBe(2);
    } finally {
      delete process.env.OFFLINE_PC_LOCAL_MODE;
    }
  });

  it("refuses the entries naming a held supplier when it is discarded on the PC", async () => {
    await local.query("DELETE FROM pc_local.outbox");
    const envelope = supplierEnvelope(`${PREFIX} Discarded Supplier`);
    const add = async (status: string, kind: string, input: unknown, env: unknown = null) =>
      (
        await local.query(
          `INSERT INTO pc_local.outbox (operation_id, kind, input, envelope, local_ref, user_id, company_id, status, code, overridable)
           VALUES ($1::uuid, $2, $3::jsonb, $4::jsonb, 1, 'u1', 7, $5, $6, $7) RETURNING operation_id`,
          [
            randomUUID(),
            kind,
            JSON.stringify(input),
            env === null ? null : JSON.stringify(env),
            status,
            env === null ? null : DUPLICATE,
            env !== null,
          ]
        )
      ).rows[0].operation_id as string;
    const held = await add("conflict", "supplier.create.v1", {}, envelope);
    const purchase = await add("waiting", "voucher.purchase.v1", {
      entries: [{ supplierId: envelope.localSupplierId }],
    });
    const unrelated = await add("pending", "voucher.purchase.v1", { entries: [{ supplierId: 42 }] });

    // A merge is offered for a held supplier too; a discard refuses its dependents.
    await expect(
      resolveConflict(local, null, purchase, "approve", {
        // outbox.mjs is JavaScript: its `mergeInto = null` default is inferred as null-only.
        mergeInto: 5 as number | null,
      } as Parameters<typeof resolveConflict>[4])
    ).rejects.toMatchObject({
      code: "PC_SYNC_CONFLICT_NOT_FOUND",
    });
    expect(await resolveConflict(local, null, held, "discard")).toEqual({
      discarded: true,
      dependentsRefused: 1,
    });
    const { rows } = await local.query("SELECT operation_id, status, code FROM pc_local.outbox");
    const byId = new Map(rows.map((r) => [r.operation_id, [r.status, r.code]]));
    expect(byId.get(purchase)).toEqual(["refused", "PC_SYNC_NAMES_DISCARDED_SUPPLIER"]);
    expect(byId.get(unrelated)).toEqual(["pending", null]);
    await local.query("DELETE FROM pc_local.outbox");
  });
});
