/**
 * Full offline mode (Phase D2): posted vouchers reversed on a PC offline.
 *
 * The PC records `voucher.reversal.v1` ("reverse" with a reason, or "exact")
 * with the SHA-256 of the original as it saw it. Proves: each mode posts one
 * mirror voucher through the live code (the original untouched; a replay
 * answers replayed); an original changed in the cloud meanwhile is held until
 * an approver lets the reversal post against the current version; an original
 * already reversed in the cloud is held (it can only be rejected); the evidence
 * refuses a "reverse" without a reason and an "exact" with one; and the PC
 * records the reversal with the digest the cloud checks and the day it was made.
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { randomUUID } from "node:crypto";
import request from "supertest";
import { Client } from "pg";
import { drizzle } from "drizzle-orm/node-postgres";
import * as schema from "@shared/schema";
import { businessToday } from "../server/lib/dateUtils";
import { pool } from "../server/db";
import {
  phase9VoucherReversalEnvelope,
  type Phase9VoucherReversalEvidence,
} from "../server/edge/voucherReversalEnvelope.mjs";
import { phase9AnyVoucherSnapshotTx } from "../server/edge/paymentSnapshot";
import { capturePcReversalTx, pcReversalSnapshotTx } from "../server/services/vouchers/reversalPcCapture";
import { loadPcSyncPolicy } from "../server/offline/pcSync/tablePolicy.mjs";
import { prepareLocalDatabase } from "../scripts/pc-sync/local/localStore.mjs";
import { applyMigrations, databaseUrlFor } from "./helpers/migrateDisposableDatabase.mjs";
import { cleanupTestData, closeTestServer, seedTestData, type TestContext } from "./setup";
import { defined } from "@shared/defined";

const PREFIX = `pcrev_${Date.now()}`;
const DEVICE = randomUUID();
const KIND = "voucher.reversal.v1";
const CHANGED = "PHASE9_REVERSAL_CHANGED";
let ctx: TestContext;
let agent: ReturnType<typeof request.agent>;
let localId = 1_000_002_000;
const today = () => businessToday();

function journal(amount: string) {
  return {
    voucherDate: today(),
    notes: PREFIX,
    currency: "USD",
    entries: [
      { type: "DR", accountType: "ledger", accountId: ctx.cashAccountId, amount, narration: null },
      { type: "CR", accountType: "ledger", accountId: ctx.salesAccountId, amount, narration: null },
    ],
  };
}

async function cloudJournal(amount: string) {
  const res = await agent.post("/api/vouchers/journal").send(journal(amount));
  expect(res.status, JSON.stringify(res.body)).toBe(200);
  return Number(res.body.voucher?.id ?? res.body.id ?? res.body.voucherId);
}

async function digest(voucherId: number) {
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const value = defined(
      await phase9AnyVoucherSnapshotTx(drizzle(client, { schema }), ctx.companyId, voucherId),
      "value"
    );
    await client.query("ROLLBACK");
    return value;
  } finally {
    client.release();
  }
}

function reversalEnvelope(
  voucherId: number,
  beforeSha256: string,
  mode: "reverse" | "exact",
  reversal: Partial<Phase9VoucherReversalEvidence["reversal"]> = {}
) {
  localId += 1;
  return phase9VoucherReversalEnvelope({
    requestId: randomUUID(),
    companyId: ctx.companyId,
    actorUserId: ctx.userId,
    actorUsername: `${PREFIX}_testuser`,
    localVoucherId: localId,
    voucherRef: { origin: "cloud", voucherId },
    beforeSha256,
    mode,
    reversal: {
      reversalDate: today(),
      reason: mode === "reverse" ? "Entered twice" : null,
      description: null,
      ...reversal,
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

/** The ledger debited by a voucher's lines (a reversal of the journal debits the sales account). */
async function debited(voucherId: number) {
  const { rows } = await pool.query(
    "SELECT ledger_account_id, debit_amount::numeric AS d FROM voucher_entries WHERE voucher_id = $1 AND debit_amount > 0",
    [voucherId]
  );
  return rows.map((r) => [Number(r.ledger_account_id), Number(r.d)]);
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

describe("PC offline reversals: in the cloud", () => {
  it.each(["reverse", "exact"] as const)(
    "posts one mirror voucher for a %s reversal, the original untouched",
    async (mode) => {
      const id = await cloudJournal("25.00");
      const envelope = reversalEnvelope(id, await digest(id), mode);
      const first = await deliver(envelope);
      expect(first.status, JSON.stringify(first.body)).toBe(200);
      const reversalId = Number(first.body.cloudRef);
      expect(reversalId).not.toBe(id);
      expect(await debited(reversalId)).toEqual([[ctx.salesAccountId, 25]]);
      expect(await debited(id)).toEqual([[ctx.cashAccountId, 25]]);
      expect((await deliver(envelope)).body).toMatchObject({ replayed: true, cloudRef: reversalId });
    }
  );

  it("holds a reversal of an original changed in the cloud until an approver lets it post against the current version", async () => {
    const id = await cloudJournal("30.00");
    const seen = await digest(id);
    expect((await agent.patch(`/api/vouchers/${id}/journal`).send(journal("33.00"))).status).toBe(200);
    const envelope = reversalEnvelope(id, seen, "reverse");
    const held = await deliver(envelope);
    expect(held.status).toBe(409);
    expect(held.body).toMatchObject({ code: CHANGED, overridable: true });
    const approved = await deliver(envelope, CHANGED);
    expect(approved.status, JSON.stringify(approved.body)).toBe(200);
    expect(await debited(Number(approved.body.cloudRef))).toEqual([[ctx.salesAccountId, 33]]);
  });

  it("holds a reversal of an original already reversed in the cloud", async () => {
    const id = await cloudJournal("40.00");
    const seen = await digest(id);
    expect((await agent.post(`/api/vouchers/${id}/reverse`).send({ reason: "cloud first" })).status).toBe(201);
    const held = await deliver(reversalEnvelope(id, seen, "reverse"), CHANGED);
    expect(held.status).toBe(409);
    expect(held.body).toMatchObject({ code: "PHASE9_REVERSAL_REFUSED", overridable: false });
  });

  it("refuses a reverse without a reason and an exact reversal with one", () => {
    expect(() => reversalEnvelope(5, "a".repeat(64), "reverse", { reason: null })).toThrow(
      "PHASE9_VOUCHER_REVERSAL_EVIDENCE_INVALID"
    );
    expect(() => reversalEnvelope(5, "a".repeat(64), "exact", { reason: "no" })).toThrow(
      "PHASE9_VOUCHER_REVERSAL_EVIDENCE_INVALID"
    );
  });
});

describe("PC offline reversals: on the PC", () => {
  let admin: Client;
  let local: Client;

  beforeAll(async () => {
    admin = new Client({ connectionString: process.env.DATABASE_URL, ssl: false });
    await admin.connect();
    await admin.query("DROP DATABASE IF EXISTS pcsync_local_reversal_test WITH (FORCE)");
    await admin.query("CREATE DATABASE pcsync_local_reversal_test");
    const url = databaseUrlFor(defined(process.env.DATABASE_URL, "DATABASE_URL"), "pcsync_local_reversal_test");
    applyMigrations(url);
    local = new Client({ connectionString: url, ssl: false });
    await local.connect();
    await prepareLocalDatabase(local, defined(loadPcSyncPolicy().redact, "loadPcSyncPolicy().redact"));
    await local.query("INSERT INTO companies (id, code, name) VALUES (7, 'PC7', 'PC Company')");
  }, 120_000);

  afterAll(async () => {
    delete process.env.OFFLINE_PC_LOCAL_MODE;
    await local?.end().catch(() => undefined);
    await admin?.query("DROP DATABASE IF EXISTS pcsync_local_reversal_test WITH (FORCE)").catch(() => undefined);
    await admin?.end().catch(() => undefined);
  });

  it("records the reversal with the digest the cloud checks and the day it was made", async () => {
    await local.query(
      `INSERT INTO vouchers (id, company_id, voucher_number, voucher_type, voucher_date, total_amount, currency)
       VALUES (701, 7, 'PAY-701', 'Payment', CURRENT_DATE, 10, 'USD')`
    );
    const pcDb = drizzle(local, { schema });
    process.env.OFFLINE_PC_LOCAL_MODE = "entry";
    try {
      const expected = await pcDb.transaction(async (tx) => {
        const seen = await pcReversalSnapshotTx(tx, 7, 701);
        await capturePcReversalTx(tx, {
          companyId: 7,
          originalVoucherId: 701,
          reversalVoucherId: 1_000_000_701,
          beforeSha256: seen,
          mode: "reverse",
          reversalDate: undefined,
          reason: "  duplicate  ",
          description: null,
          actor: { userId: "pc-user", username: "pc.clerk" },
        });
        return seen;
      });
      const { rows } = await local.query("SELECT kind, local_ref, envelope FROM pc_local.outbox");
      expect(rows).toHaveLength(1);
      expect(rows[0]).toMatchObject({ kind: KIND, local_ref: 1_000_000_701 });
      expect(rows[0].envelope).toMatchObject({
        voucherRef: { origin: "cloud", voucherId: 701 },
        beforeSha256: expected,
        mode: "reverse",
        reversal: { reversalDate: today(), reason: "duplicate", description: null },
      });
      await expect(pcDb.transaction((t) => pcReversalSnapshotTx(t, 7, 999))).rejects.toThrow(
        "OFFLINE_PC_LOCAL_CHANGE_NOT_SUPPORTED"
      );
    } finally {
      delete process.env.OFFLINE_PC_LOCAL_MODE;
    }
  });
});
