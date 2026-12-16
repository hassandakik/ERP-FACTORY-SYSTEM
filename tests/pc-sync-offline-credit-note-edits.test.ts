/**
 * Full offline mode (Phase D4b): Credit and Debit Notes edited on a PC offline.
 *
 * The PC records `credit-note.edit.v1` with the note's new inputs and the
 * digest of the note as it saw it. Proves: the cloud edits a note (its cloud
 * id, or the PC's own create through its receipt) through the live service,
 * once; an edit of a note changed in the cloud since is held as
 * PHASE9_CREDIT_NOTE_CHANGED and applies on approval; a refusal by the service
 * is held; the evidence refuses a bad edit; and the PC records the edit in its
 * own transaction.
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { randomUUID } from "node:crypto";
import request from "supertest";
import { Client } from "pg";
import { drizzle } from "drizzle-orm/node-postgres";
import * as schema from "@shared/schema";
import { db, pool } from "../server/db";
import { capturePcCreditNoteEditTx } from "../server/services/inventory/creditNotePcCapture";
import { phase9VoucherSnapshotTx } from "../server/edge/paymentSnapshot";
import { loadPcSyncPolicy } from "../server/offline/pcSync/tablePolicy.mjs";
import { prepareLocalDatabase } from "../scripts/pc-sync/local/localStore.mjs";
import { applyMigrations, databaseUrlFor } from "./helpers/migrateDisposableDatabase.mjs";
import {
  phase9CreditNoteCreateEnvelope,
  phase9CreditNoteEditEnvelope,
  type Phase9CreditNoteEditEvidence,
} from "../server/edge/creditNoteEnvelope.mjs";
import { cleanupTestData, closeTestServer, seedTestData, type TestContext } from "./setup";
import { defined } from "@shared/defined";

const PREFIX = `pccnedit_${Date.now()}`;
const DEVICE = randomUUID();
let ctx: TestContext;
let agent: ReturnType<typeof request.agent>;
let localId = 1_000_004_500;
const today = () => new Date().toISOString().slice(0, 10);

const item = (quantity: string, refundRate = "10", locationId?: number) => ({
  stockItemId: ctx.stockItemIds[0],
  locationId: locationId ?? ctx.locationId,
  quantity,
  refundRate,
  inventoryCost: "10",
  originalCurrencyRate: null,
});

function deliver(kind: string, envelope: { requestId: string; localVoucherId: number }, override?: string) {
  return agent.post("/api/offline/pc-sync/operations").send({
    deviceId: DEVICE,
    operationId: envelope.requestId,
    kind,
    localRef: envelope.localVoucherId,
    capturedAt: new Date().toISOString(),
    envelope,
    ...(override ? { override } : {}),
  });
}

async function createNote(quantity = "2") {
  localId += 1;
  const envelope = phase9CreditNoteCreateEnvelope({
    requestId: randomUUID(),
    companyId: ctx.companyId,
    actorUserId: ctx.userId,
    actorUsername: `${PREFIX}_testuser`,
    localVoucherId: localId,
    note: {
      noteType: "Credit Note",
      voucherDate: today(),
      cashAccountId: ctx.cashAccountId,
      cashAccountType: "ledger",
      description: `${PREFIX} return`,
      currency: null,
      exchangeRate: null,
      items: [item(quantity)],
    },
  });
  const res = await deliver("credit-note.create.v1", envelope);
  expect(res.status, JSON.stringify(res.body)).toBe(200);
  return { localVoucherId: localId, voucherId: Number(res.body.cloudRef) };
}

const digest = (voucherId: number) =>
  db.transaction((tx) => phase9VoucherSnapshotTx(tx, ctx.companyId, voucherId, ["Credit Note", "Debit Note"]));

function editEnvelope(
  ref: Phase9CreditNoteEditEvidence["voucherRef"],
  localVoucherId: number,
  beforeSha256: string,
  items = [item("3", "12")]
) {
  return phase9CreditNoteEditEnvelope({
    requestId: randomUUID(),
    companyId: ctx.companyId,
    actorUserId: ctx.userId,
    actorUsername: `${PREFIX}_testuser`,
    localVoucherId,
    voucherRef: ref,
    beforeSha256,
    edit: {
      voucherDate: null,
      cashAccountId: ctx.cashAccountId,
      cashAccountType: "ledger",
      description: `${PREFIX} edited`,
      currency: null,
      exchangeRate: null,
      items,
    },
  });
}

async function noteTotals(voucherId: number) {
  const { rows } = await pool.query(
    `SELECT sum(e.debit_amount)::numeric AS d, sum(e.credit_amount)::numeric AS c, max(v.description) AS description
       FROM voucher_entries e JOIN vouchers v ON v.id = e.voucher_id WHERE e.voucher_id = $1`,
    [voucherId]
  );
  return { debit: Number(rows[0].d), credit: Number(rows[0].c), description: rows[0].description };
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
  await pool.query("ALTER TABLE factory_edge_applied_events DISABLE TRIGGER USER");
  await pool.query("DELETE FROM factory_edge_applied_events WHERE site_id = $1::uuid", [DEVICE]);
  await pool.query("ALTER TABLE factory_edge_applied_events ENABLE TRIGGER USER");
  await cleanupTestData(PREFIX);
  closeTestServer();
}, 60_000);

describe("PC offline credit note edits: in the cloud", () => {
  it("edits a note by its cloud id through the live service, once", async () => {
    const note = await createNote();
    const envelope = editEnvelope(
      { origin: "cloud", voucherId: note.voucherId },
      note.voucherId,
      defined(await digest(note.voucherId), "(await digest(note.voucherId))")
    );
    const first = await deliver("credit-note.edit.v1", envelope);
    expect(first.status, JSON.stringify(first.body)).toBe(200);
    expect(Number(first.body.cloudRef)).toBe(note.voucherId);
    expect(await noteTotals(note.voucherId)).toEqual({ debit: 36, credit: 36, description: `${PREFIX} edited` });
    expect((await deliver("credit-note.edit.v1", envelope)).body).toMatchObject({ replayed: true });
    expect(await noteTotals(note.voucherId)).toMatchObject({ debit: 36, credit: 36 });
  });

  it("edits the PC's own note through its create's receipt", async () => {
    const note = await createNote();
    const res = await deliver(
      "credit-note.edit.v1",
      editEnvelope(
        { origin: "lan", localVoucherId: note.localVoucherId },
        note.localVoucherId,
        defined(await digest(note.voucherId), "(await digest(note.voucherId))")
      )
    );
    expect(res.status, JSON.stringify(res.body)).toBe(200);
    expect(Number(res.body.cloudRef)).toBe(note.voucherId);
    expect((await noteTotals(note.voucherId)).debit).toBe(36);
  });

  it("holds an edit of a note changed in the cloud, applies it on approval, and holds a refusal", async () => {
    const note = await createNote();
    const stale = "0".repeat(64);
    const envelope = editEnvelope({ origin: "cloud", voucherId: note.voucherId }, note.voucherId, stale);
    const held = await deliver("credit-note.edit.v1", envelope);
    expect(held.status).toBe(409);
    expect(held.body).toMatchObject({ code: "PHASE9_CREDIT_NOTE_CHANGED", overridable: true });
    expect((await noteTotals(note.voucherId)).debit).toBe(20);
    const approved = await deliver("credit-note.edit.v1", envelope, "PHASE9_CREDIT_NOTE_CHANGED");
    expect(approved.status, JSON.stringify(approved.body)).toBe(200);
    expect((await noteTotals(note.voucherId)).debit).toBe(36);

    const refused = await deliver(
      "credit-note.edit.v1",
      editEnvelope(
        { origin: "cloud", voucherId: note.voucherId },
        note.voucherId,
        defined(await digest(note.voucherId), "(await digest(note.voucherId))"),
        [item("1", "10", 999_999)]
      )
    );
    expect(refused.status).toBe(409);
    expect(refused.body).toMatchObject({ code: "PHASE9_CREDIT_NOTE_EDIT_REFUSED", overridable: false });
  });

  it("holds an edit of a note it cannot find, and refuses a bad edit in the evidence", async () => {
    const missing = await deliver(
      "credit-note.edit.v1",
      editEnvelope({ origin: "lan", localVoucherId: 1_000_004_999 }, 1_000_004_999, "a".repeat(64))
    );
    expect(missing.status).toBe(409);
    expect(missing.body).toMatchObject({ code: "PHASE9_CREDIT_NOTE_MISSING" });
    expect(() => editEnvelope({ origin: "cloud", voucherId: 1 }, 1, "not-a-digest")).toThrow(
      "PHASE9_CREDIT_NOTE_EVIDENCE_INVALID"
    );
    expect(() => editEnvelope({ origin: "cloud", voucherId: 1 }, 1, "a".repeat(64), [item("0")])).toThrow(
      "PHASE9_CREDIT_NOTE_EVIDENCE_INVALID"
    );
  });
});

describe("PC offline credit note edits: on the PC", () => {
  let admin: Client;
  let local: Client;

  beforeAll(async () => {
    admin = new Client({ connectionString: process.env.DATABASE_URL, ssl: false });
    await admin.connect();
    await admin.query("DROP DATABASE IF EXISTS pcsync_local_credit_note_edit_test WITH (FORCE)");
    await admin.query("CREATE DATABASE pcsync_local_credit_note_edit_test");
    const url = databaseUrlFor(defined(process.env.DATABASE_URL, "DATABASE_URL"), "pcsync_local_credit_note_edit_test");
    applyMigrations(url);
    local = new Client({ connectionString: url, ssl: false });
    await local.connect();
    await prepareLocalDatabase(local, defined(loadPcSyncPolicy().redact, "loadPcSyncPolicy().redact"));
  }, 120_000);

  afterAll(async () => {
    delete process.env.OFFLINE_PC_LOCAL_MODE;
    await local?.end().catch(() => undefined);
    await admin
      ?.query("DROP DATABASE IF EXISTS pcsync_local_credit_note_edit_test WITH (FORCE)")
      .catch(() => undefined);
    await admin?.end().catch(() => undefined);
  });

  it("records the edit with the note it names and its digest, and refuses one the cloud could not replay", async () => {
    const pcDb = drizzle(local, { schema });
    const input = {
      cashAccountId: 3,
      cashAccountType: "ledger",
      items: [{ stockItemId: 4, locationId: 5, quantity: 2, refundRate: "10.50", inventoryCost: "9" }],
    };
    const actor = { userId: "u", username: "pc.clerk" };
    process.env.OFFLINE_PC_LOCAL_MODE = "entry";
    try {
      await pcDb.transaction((t) =>
        capturePcCreditNoteEditTx(t, {
          companyId: 7,
          voucherId: 1_000_000_802,
          beforeSha256: "b".repeat(64),
          input,
          actor,
        })
      );
      await pcDb.transaction((t) =>
        capturePcCreditNoteEditTx(t, {
          companyId: 7,
          voucherId: 55,
          beforeSha256: "c".repeat(64),
          input: { ...input, voucherDate: today() },
          actor,
        })
      );
      const { rows } = await local.query("SELECT kind, local_ref, envelope FROM pc_local.outbox ORDER BY id");
      expect(rows).toHaveLength(2);
      expect(rows[0]).toMatchObject({ kind: "credit-note.edit.v1", local_ref: 1_000_000_802 });
      expect(rows[0].envelope).toMatchObject({
        voucherRef: { origin: "lan", localVoucherId: 1_000_000_802 },
        beforeSha256: "b".repeat(64),
        edit: { voucherDate: null, items: [{ quantity: "2", refundRate: "10.5" }] },
      });
      expect(rows[1].envelope).toMatchObject({
        voucherRef: { origin: "cloud", voucherId: 55 },
        edit: { voucherDate: today() },
      });
      await expect(
        pcDb.transaction((t) =>
          capturePcCreditNoteEditTx(t, {
            companyId: 7,
            voucherId: 55,
            beforeSha256: null,
            input,
            actor,
          })
        )
      ).rejects.toThrow("OFFLINE_PC_LOCAL_CHANGE_NOT_SUPPORTED");
    } finally {
      delete process.env.OFFLINE_PC_LOCAL_MODE;
    }
  });
});
