/**
 * Full offline mode (Phase D1): posted Journals edited on a PC offline.
 *
 * The PC records `voucher.journal-edit.v1` with the journal's new inputs and
 * the SHA-256 of the voucher as it saw it. Proves: the edit applies once
 * through the live code (a replay answers replayed); a journal changed in the
 * cloud meanwhile is held, the cloud's version kept until an approver lets the
 * PC's edit win; a removed journal is held; a journal made on the same PC is
 * found through its create's receipt; the evidence refuses an optional journal
 * and a bad digest; on a PC an optional journal's edit is refused (it would
 * commit unrecorded); and the PC records the edit with the digest the cloud
 * checks, refusing a journal with an intercompany counterpart.
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { randomUUID } from "node:crypto";
import request from "supertest";
import { Client } from "pg";
import { drizzle } from "drizzle-orm/node-postgres";
import * as schema from "@shared/schema";
import { pool, type DbTransaction } from "../server/db";
import { phase9JournalEditEnvelope, type Phase9JournalVoucherRef } from "../server/edge/phase9JournalEnvelope.mjs";
import { phase9VoucherSnapshotTx } from "../server/edge/phase9PaymentSnapshot";
import { capturePcJournalEditTx, pcJournalEditSnapshotTx } from "../server/routes/vouchers/journalPcCapture";
import { loadPcSyncPolicy } from "../server/offline/pcSync/tablePolicy.mjs";
import { prepareLocalDatabase } from "../scripts/pc-sync/local/localStore.mjs";
import { applyMigrations, databaseUrlFor } from "./helpers/migrateDisposableDatabase.mjs";
import { cleanupTestData, closeTestServer, seedTestData, type TestContext } from "./setup";

const PREFIX = `pcjedit_${Date.now()}`;
const DEVICE = randomUUID();
const KIND = "voucher.journal-edit.v1";
const CHANGED = "PHASE9_JOURNAL_CHANGED";
let ctx: TestContext;
let agent: ReturnType<typeof request.agent>;
let localRef = 1_000_001_000;
const today = () => new Date().toISOString().slice(0, 10);

function journal(amount: string, notes = PREFIX) {
  return {
    voucherDate: today(),
    notes,
    currency: "USD",
    entries: [
      { type: "DR", accountType: "ledger", accountId: ctx.cashAccountId, amount, narration: null },
      { type: "CR", accountType: "ledger", accountId: ctx.salesAccountId, amount, narration: null },
    ],
  };
}

async function cloudJournal(amount: string, extra: Record<string, unknown> = {}) {
  const res = await agent.post("/api/vouchers/journal").send({ ...journal(amount), ...extra });
  expect(res.status, JSON.stringify(res.body)).toBe(200);
  return Number(res.body.voucher?.id ?? res.body.id ?? res.body.voucherId);
}

async function digest(voucherId: number): Promise<string> {
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const value = await phase9VoucherSnapshotTx(
      drizzle(client, { schema }) as unknown as DbTransaction,
      ctx.companyId,
      voucherId,
      ["Journal"]
    );
    await client.query("ROLLBACK");
    return value!;
  } finally {
    client.release();
  }
}

function editEnvelope(ref: Phase9JournalVoucherRef, beforeSha256: string, amount: string, localVoucherId = 0) {
  return phase9JournalEditEnvelope({
    requestId: randomUUID(),
    companyId: ctx.companyId,
    actorUserId: ctx.userId,
    actorUsername: `${PREFIX}_testuser`,
    localVoucherId: localVoucherId || (ref.origin === "cloud" ? ref.voucherId : ref.localVoucherId),
    voucherRef: ref,
    beforeSha256,
    journal: {
      voucherDate: today(),
      entries: [
        { type: "DR", accountType: "ledger", accountId: ctx.cashAccountId, amount, narration: null },
        { type: "CR", accountType: "ledger", accountId: ctx.salesAccountId, amount, narration: null },
      ],
      notes: `${PREFIX} edited offline`,
      optional: false,
      currency: "USD",
      exchangeRate: null,
      effectiveDate: null,
    },
  });
}

function deliver(envelope: { requestId: string; localVoucherId: number }, override?: string) {
  return agent.post("/api/offline/pc-sync/operations").send({
    deviceId: DEVICE,
    operationId: envelope.requestId,
    kind: KIND,
    localRef: envelope.localVoucherId,
    capturedAt: new Date().toISOString(),
    envelope,
    ...(override ? { override } : {}),
  });
}

async function debits(voucherId: number) {
  const { rows } = await pool.query(
    "SELECT debit_amount::numeric AS d FROM voucher_entries WHERE voucher_id = $1 AND debit_amount > 0 ORDER BY id",
    [voucherId]
  );
  return rows.map((r) => Number(r.d));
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
  await cleanupTestData(PREFIX);
  closeTestServer();
}, 60_000);

describe("PC offline journal edits: in the cloud", () => {
  it("applies the edit once through the live code", async () => {
    const id = await cloudJournal("50.00");
    const envelope = editEnvelope({ origin: "cloud", voucherId: id }, await digest(id), "75.00");
    const first = await deliver(envelope);
    expect(first.status, JSON.stringify(first.body)).toBe(200);
    expect(first.body).toMatchObject({ outcome: "cloud-applied", cloudRef: id });
    expect(await debits(id)).toEqual([75]);
    expect((await deliver(envelope)).body).toMatchObject({ replayed: true, cloudRef: id });
    const { rows } = await pool.query("SELECT description FROM vouchers WHERE id = $1", [id]);
    expect(rows[0].description).toBe(`${PREFIX} edited offline`);
  });

  it("holds an edit of a journal changed in the cloud until an approver lets the PC's edit win", async () => {
    const id = await cloudJournal("40.00");
    const seen = await digest(id);
    const live = await agent.patch(`/api/vouchers/${id}/journal`).send(journal("44.00"));
    expect(live.status, JSON.stringify(live.body)).toBe(200);
    const envelope = editEnvelope({ origin: "cloud", voucherId: id }, seen, "48.00");
    const held = await deliver(envelope);
    expect(held.status).toBe(409);
    expect(held.body).toMatchObject({ code: CHANGED, overridable: true });
    expect(await debits(id)).toEqual([44]);
    const approved = await deliver(envelope, CHANGED);
    expect(approved.status, JSON.stringify(approved.body)).toBe(200);
    expect(await debits(id)).toEqual([48]);
  });

  it("holds an edit of a removed journal", async () => {
    const id = await cloudJournal("30.00");
    const seen = await digest(id);
    expect((await agent.delete(`/api/vouchers/${id}`)).status).toBe(200);
    const held = await deliver(editEnvelope({ origin: "cloud", voucherId: id }, seen, "31.00"));
    expect(held.status).toBe(409);
    expect(held.body).toMatchObject({ code: "PHASE9_JOURNAL_MISSING", overridable: false });
  });

  it("finds a journal made on the same PC through its create's receipt", async () => {
    localRef += 1;
    const created = await agent.post("/api/offline/pc-sync/operations").send({
      deviceId: DEVICE,
      operationId: randomUUID(),
      kind: "voucher.journal.v1",
      localRef,
      capturedAt: new Date().toISOString(),
      input: {
        voucherDate: today(),
        notes: PREFIX,
        entries: [
          { type: "DR", accountType: "ledger", accountId: ctx.cashAccountId, amount: "20.00" },
          { type: "CR", accountType: "ledger", accountId: ctx.salesAccountId, amount: "20.00" },
        ],
      },
    });
    expect(created.status, JSON.stringify(created.body)).toBe(200);
    const cloudId = Number(created.body.cloudRef);
    const res = await deliver(
      editEnvelope({ origin: "lan", localVoucherId: localRef }, await digest(cloudId), "22.00")
    );
    expect(res.status, JSON.stringify(res.body)).toBe(200);
    expect(res.body.cloudRef).toBe(cloudId);
    expect(await debits(cloudId)).toEqual([22]);
  });

  it("refuses an optional journal and a bad digest in the evidence", () => {
    const good = editEnvelope({ origin: "cloud", voucherId: 5 }, "a".repeat(64), "1.00");
    expect(() => phase9JournalEditEnvelope({ ...good, journal: { ...good.journal, optional: true } })).toThrow(
      "PHASE9_JOURNAL_EVIDENCE_INVALID"
    );
    expect(() => phase9JournalEditEnvelope({ ...good, beforeSha256: "xyz" })).toThrow(
      "PHASE9_JOURNAL_EVIDENCE_INVALID"
    );
  });

  it("refuses an optional journal's edit on a PC, where it would commit unrecorded", async () => {
    const id = await cloudJournal("12.00", { optional: true });
    process.env.OFFLINE_PC_LOCAL_MODE = "entry";
    try {
      const res = await agent.patch(`/api/vouchers/${id}/journal`).send({ ...journal("13.00"), optional: true });
      expect(res.status).toBe(423);
      expect(res.body).toMatchObject({ code: "OFFLINE_PC_LOCAL_CHANGE_NOT_SUPPORTED" });
    } finally {
      delete process.env.OFFLINE_PC_LOCAL_MODE;
    }
  });
});

describe("PC offline journal edits: on the PC", () => {
  let admin: Client;
  let local: Client;

  beforeAll(async () => {
    admin = new Client({ connectionString: process.env.DATABASE_URL, ssl: false });
    await admin.connect();
    await admin.query("DROP DATABASE IF EXISTS pcsync_local_journal_edit_test WITH (FORCE)");
    await admin.query("CREATE DATABASE pcsync_local_journal_edit_test");
    const url = databaseUrlFor(process.env.DATABASE_URL!, "pcsync_local_journal_edit_test");
    applyMigrations(url);
    local = new Client({ connectionString: url, ssl: false });
    await local.connect();
    await prepareLocalDatabase(local, loadPcSyncPolicy().redact);
    await local.query("INSERT INTO companies (id, code, name) VALUES (7, 'PC7', 'PC Company')");
  }, 120_000);

  afterAll(async () => {
    delete process.env.OFFLINE_PC_LOCAL_MODE;
    await local?.end().catch(() => undefined);
    await admin?.query("DROP DATABASE IF EXISTS pcsync_local_journal_edit_test WITH (FORCE)").catch(() => undefined);
    await admin?.end().catch(() => undefined);
  });

  it("records the edit with the digest the cloud checks, and refuses one with an intercompany counterpart", async () => {
    // A journal the PC copied from the cloud (a cloud id).
    await local.query(
      `INSERT INTO vouchers (id, company_id, voucher_number, voucher_type, voucher_date, total_amount, currency)
       VALUES (501, 7, 'JV-501', 'Journal', CURRENT_DATE, 10, 'USD')`
    );
    const pcDb = drizzle(local, { schema });
    const body = {
      voucherDate: today(),
      entries: [
        { type: "DR", accountType: "ledger", accountId: 3, amount: "11" },
        { type: "CR", accountType: "ledger", accountId: 4, amount: "11" },
      ],
      notes: "  fixed  ",
      currency: "usd",
      exchangeRate: null,
      effectiveDate: null,
    };
    process.env.OFFLINE_PC_LOCAL_MODE = "entry";
    try {
      const expected = await pcDb.transaction(async (t) => {
        const tx = t as unknown as DbTransaction;
        const seen = await pcJournalEditSnapshotTx(tx, 7, 501, null);
        await capturePcJournalEditTx(tx, {
          companyId: 7,
          voucherId: 501,
          beforeSha256: seen,
          body,
          actor: { userId: "pc-user", username: "pc.clerk" },
        });
        return seen;
      });
      const { rows } = await local.query("SELECT kind, local_ref, envelope FROM pc_local.outbox");
      expect(rows).toHaveLength(1);
      expect(rows[0]).toMatchObject({ kind: KIND, local_ref: 501 });
      expect(rows[0].envelope).toMatchObject({
        voucherRef: { origin: "cloud", voucherId: 501 },
        beforeSha256: expected,
        journal: { notes: "fixed", currency: "USD", optional: false, entries: [{ amount: "11" }, { amount: "11" }] },
      });
      await expect(
        pcDb.transaction((t) => pcJournalEditSnapshotTx(t as unknown as DbTransaction, 7, 501, { otherCompanyId: 9 }))
      ).rejects.toThrow("OFFLINE_PC_LOCAL_CHANGE_NOT_SUPPORTED");
    } finally {
      delete process.env.OFFLINE_PC_LOCAL_MODE;
    }
  });
});
