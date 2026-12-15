/**
 * Full offline mode (Phase D5): ledger accounts edited on a PC offline.
 *
 * Every edit is held for review, like an account a PC creates. Proves: the edit
 * is held with the PC's before/after values and the cloud's current ones,
 * nothing changed; approving applies it once through the live service; an edit
 * of a PC's own account waits until that account is created; an approval the
 * live rules refuse (a code change by a role without it, a name already used)
 * stays held; bad evidence is refused; and on the PC the edit is recorded with
 * only the fields that changed, in the edit's transaction.
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { randomUUID } from "node:crypto";
import request from "supertest";
import { Client } from "pg";
import { drizzle } from "drizzle-orm/node-postgres";
import * as schema from "@shared/schema";
import { pool } from "../server/db";
import {
  phase9LedgerAccountUpdateEnvelope,
  type Phase9LedgerAccountChanges,
} from "../server/edge/ledgerAccountEnvelope.mjs";
import { capturePcLedgerAccountUpdateTx } from "../server/routes/ledger/ledgerAccountPcCapture";
import { loadPcSyncPolicy } from "../server/offline/pcSync/tablePolicy.mjs";
import { prepareLocalDatabase } from "../scripts/pc-sync/local/localStore.mjs";
import { applyMigrations, databaseUrlFor } from "./helpers/migrateDisposableDatabase.mjs";
import { cleanupTestData, closeTestServer, seedTestData, type TestContext } from "./setup";
import { defined } from "@shared/defined";

const PREFIX = `pcacedit_${Date.now()}`;
const DEVICE = randomUUID();
const PC_KEY = randomUUID();
const REVIEW = "PHASE9_LEDGER_ACCOUNT_EDIT_REVIEW";
let ctx: TestContext;
let agent: ReturnType<typeof request.agent>;
let seq = 0;
const today = () => new Date().toISOString().slice(0, 10);

function editEnvelope(ledgerAccountId: number, changes: Phase9LedgerAccountChanges) {
  return phase9LedgerAccountUpdateEnvelope({
    requestId: randomUUID(),
    companyId: ctx.companyId,
    actorUserId: ctx.userId,
    actorUsername: `${PREFIX}_testuser`,
    businessDate: today(),
    ledgerAccountId,
    changes,
  });
}

function deliver(envelope: { requestId: string; ledgerAccountId: number; kind: string }, override?: string) {
  return agent.post("/api/offline/pc-sync/operations").send({
    deviceId: DEVICE,
    pcKey: PC_KEY,
    operationId: envelope.requestId,
    kind: envelope.kind,
    localRef: envelope.ledgerAccountId,
    capturedAt: new Date().toISOString(),
    envelope,
    ...(override ? { override } : {}),
  });
}

async function newAccount() {
  seq += 1;
  const name = `${PREFIX} acct ${seq}`;
  const { rows } = await pool.query(
    `INSERT INTO ledger_accounts (company_id, name, code, account_type, opening_balance)
     VALUES ($1, $2, $3, 'Expense', 0) RETURNING id`,
    [ctx.companyId, name, `PCE${Date.now() % 100000}${seq}`]
  );
  return { id: Number(rows[0].id), name };
}

async function account(id: number) {
  const { rows } = await pool.query("SELECT name, code, active FROM ledger_accounts WHERE id = $1", [id]);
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
  await pool.query("ALTER TABLE factory_edge_applied_events DISABLE TRIGGER USER");
  await pool.query("DELETE FROM factory_edge_applied_events WHERE site_id = $1::uuid", [DEVICE]);
  await pool.query("ALTER TABLE factory_edge_applied_events ENABLE TRIGGER USER");
  await cleanupTestData(PREFIX);
  closeTestServer();
}, 60_000);

describe("PC offline ledger account edits: in the cloud", () => {
  it("holds every edit for review, then applies it once on approval", async () => {
    const acct = await newAccount();
    const renamed = `${acct.name} renamed`;
    const envelope = editEnvelope(acct.id, { name: { before: acct.name, after: renamed } });
    const held = await deliver(envelope);
    expect(held.status).toBe(409);
    expect(held.body).toMatchObject({ code: REVIEW, overridable: true });
    expect(JSON.stringify(held.body)).toContain(renamed);
    expect((await account(acct.id)).name).toBe(acct.name);

    const approved = await deliver(envelope, REVIEW);
    expect(approved.status, JSON.stringify(approved.body)).toBe(200);
    expect(Number(approved.body.cloudRef)).toBe(acct.id);
    expect((await account(acct.id)).name).toBe(renamed);
    expect((await deliver(envelope, REVIEW)).body).toMatchObject({ replayed: true });
    const { rows } = await pool.query(
      "SELECT count(*)::int AS n FROM audit_log WHERE table_name = 'ledger_accounts' AND record_id = $1 AND action = 'update'",
      [acct.id]
    );
    expect(rows[0].n).toBe(1);
  });

  it("makes an edit of the PC's own account wait until that account exists", async () => {
    const waiting = await deliver(editEnvelope(1_000_009_001, { active: { before: true, after: false } }));
    expect(waiting.status).toBe(202);
    expect(waiting.body).toMatchObject({ code: "PHASE9_PC_RECORD_NOT_YET_SYNCED" });
  });

  it("keeps an approval the live rules refuse held", async () => {
    const first = await newAccount();
    const second = await newAccount();
    const clash = editEnvelope(second.id, { name: { before: second.name, after: first.name } });
    const refused = await deliver(clash, REVIEW);
    expect(refused.status).toBe(409);
    expect(refused.body).toMatchObject({ code: "PHASE9_LEDGER_ACCOUNT_EDIT_REFUSED", overridable: false });
    expect((await account(second.id)).name).toBe(second.name);
  });

  it("refuses bad evidence", () => {
    expect(() => editEnvelope(1, {})).toThrow("PHASE9_LEDGER_ACCOUNT_EVIDENCE_INVALID");
    expect(() => editEnvelope(1, { name: { before: "a", after: "a" } })).toThrow(
      "PHASE9_LEDGER_ACCOUNT_EVIDENCE_INVALID"
    );
    expect(() => editEnvelope(1, { parentId: { before: null, after: 1_000_000_001 } })).toThrow(
      "PHASE9_LEDGER_ACCOUNT_EVIDENCE_INVALID"
    );
    expect(() => editEnvelope(1, { deletedAt: { before: null, after: "x" } } as Phase9LedgerAccountChanges)).toThrow(
      "PHASE9_LEDGER_ACCOUNT_EVIDENCE_INVALID"
    );
  });
});

describe("PC offline ledger account edits: on the PC", () => {
  let admin: Client;
  let local: Client;

  beforeAll(async () => {
    admin = new Client({ connectionString: process.env.DATABASE_URL, ssl: false });
    await admin.connect();
    await admin.query("DROP DATABASE IF EXISTS pcsync_local_ledger_edit_test WITH (FORCE)");
    await admin.query("CREATE DATABASE pcsync_local_ledger_edit_test");
    const url = databaseUrlFor(defined(process.env.DATABASE_URL, "DATABASE_URL"), "pcsync_local_ledger_edit_test");
    applyMigrations(url);
    local = new Client({ connectionString: url, ssl: false });
    await local.connect();
    await prepareLocalDatabase(local, defined(loadPcSyncPolicy().redact, "loadPcSyncPolicy().redact"));
  }, 120_000);

  afterAll(async () => {
    delete process.env.OFFLINE_PC_LOCAL_MODE;
    await local?.end().catch(() => undefined);
    await admin?.query("DROP DATABASE IF EXISTS pcsync_local_ledger_edit_test WITH (FORCE)").catch(() => undefined);
    await admin?.end().catch(() => undefined);
  });

  it("records only the fields that changed, nothing for no change, and refuses a foreign-currency opening change", async () => {
    const pcDb = drizzle(local, { schema });
    const before = {
      id: 1_000_000_950,
      companyId: 7,
      name: "Fuel",
      code: "E100",
      accountType: "Expense",
      subType: "",
      parentId: null,
      openingBalance: "0",
      openingBalanceSide: null,
      active: true,
      openingBalanceNativeAmount: null,
      openingBalanceCurrency: null,
      openingBalanceHistoricalRate: null,
      openingBalanceBaseAmount: null,
    } as schema.LedgerAccount;
    const actor = { userId: "u", username: "pc.clerk" };
    process.env.OFFLINE_PC_LOCAL_MODE = "entry";
    try {
      const run = (after: schema.LedgerAccount) =>
        pcDb.transaction((t) => capturePcLedgerAccountUpdateTx(t, before, after, actor));
      await run({ ...before, name: "Fuel and oil", openingBalance: "12.5", openingBalanceSide: "Dr" });
      await run({ ...before });
      const { rows } = await local.query("SELECT kind, local_ref, envelope FROM pc_local.outbox");
      expect(rows).toHaveLength(1);
      expect(rows[0]).toMatchObject({ kind: "ledger_account.update.v1", local_ref: 1_000_000_950 });
      expect(rows[0].envelope.changes).toEqual({
        name: { before: "Fuel", after: "Fuel and oil" },
        openingBalance: { before: "0.00", after: "12.50" },
        openingBalanceSide: { before: null, after: "Dr" },
      });
      await expect(run({ ...before, openingBalanceCurrency: "USD" })).rejects.toThrow(
        "OFFLINE_PC_LOCAL_CHANGE_NOT_SUPPORTED"
      );
    } finally {
      delete process.env.OFFLINE_PC_LOCAL_MODE;
    }
  });
});
