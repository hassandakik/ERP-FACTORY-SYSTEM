/**
 * Full offline mode (Phase C4): ledger accounts created on a PC offline.
 *
 * Owner decision 2026-11-21: every account a PC creates is held for review.
 * Proves: the account is held (nothing created, existing accounts of the same
 * name or code listed) and an entry naming it waits; approving creates it once
 * through the live service, keeping the PC's code when free and deriving one
 * when taken, after which the entry posts against the cloud's account; an
 * approval refused by the account rules (a name already used) stays held, and
 * the account can be approved as an existing one of the same type (refused for
 * another type or with an opening balance); bad evidence is refused; and on
 * the PC the account is recorded in its own transaction, a foreign-currency
 * opening is refused, and discarding it refuses the entries naming it.
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { randomUUID } from "node:crypto";
import request from "supertest";
import { Client } from "pg";
import { drizzle } from "drizzle-orm/node-postgres";
import * as schema from "@shared/schema";
import { pool } from "../server/db";
import {
  phase9LedgerAccountCreateEnvelope,
  type Phase9LedgerAccountFields,
} from "../server/edge/ledgerAccountEnvelope.mjs";
import { createLedgerAccountTx } from "../server/routes/ledger/ledgerAccountCreate";
import type { InsertLedgerAccount } from "@shared/schema";
import { capturePcLedgerAccountCreateTx } from "../server/routes/ledger/ledgerAccountPcCapture";
import { resolveConflict } from "../scripts/pc-sync/local/outbox.mjs";
import { loadPcSyncPolicy } from "../server/offline/pcSync/tablePolicy.mjs";
import { prepareLocalDatabase } from "../scripts/pc-sync/local/localStore.mjs";
import { applyMigrations, databaseUrlFor } from "./helpers/migrateDisposableDatabase.mjs";
import { cleanupTestData, closeTestServer, seedTestData, type TestContext } from "./setup";
import { defined } from "@shared/defined";

const PREFIX = `pcacct_${Date.now()}`;
const DEVICE = randomUUID();
const PC_KEY = randomUUID();
const REVIEW = "PHASE9_LEDGER_ACCOUNT_REVIEW";
let ctx: TestContext;
let agent: ReturnType<typeof request.agent>;
let localId = 1_000_000_900;
let codeSeq = 0;

const today = () => new Date().toISOString().slice(0, 10);

function accountEnvelope(name: string, extra: Partial<Phase9LedgerAccountFields> = {}) {
  localId += 1;
  codeSeq += 1;
  return phase9LedgerAccountCreateEnvelope({
    requestId: randomUUID(),
    companyId: ctx.companyId,
    actorUserId: ctx.userId,
    actorUsername: `${PREFIX}_testuser`,
    businessDate: today(),
    localLedgerAccountId: localId,
    account: {
      name,
      code: `PCA${Date.now() % 100000}${codeSeq}`,
      accountType: "Expense",
      subType: null,
      parentId: null,
      openingBalance: "0",
      openingBalanceSide: null,
      ...extra,
    },
  });
}

function deliver(
  envelope: { requestId: string; localLedgerAccountId: number; kind: string },
  override?: string,
  extra = {}
) {
  return agent.post("/api/offline/pc-sync/operations").send({
    deviceId: DEVICE,
    pcKey: PC_KEY,
    operationId: envelope.requestId,
    kind: envelope.kind,
    localRef: envelope.localLedgerAccountId,
    capturedAt: new Date().toISOString(),
    envelope,
    ...(override ? { override } : {}),
    ...extra,
  });
}

function expenseVoucher(ledgerAccountId: number) {
  return agent.post("/api/offline/pc-sync/operations").send({
    deviceId: DEVICE,
    pcKey: PC_KEY,
    operationId: randomUUID(),
    kind: "voucher.journal.v1",
    localRef: (localId += 1) + 50,
    capturedAt: new Date().toISOString(),
    input: {
      voucherDate: today(),
      notes: PREFIX,
      entries: [
        { type: "DR", accountType: "ledger", accountId: ledgerAccountId, amount: "15.00" },
        { type: "CR", accountType: "ledger", accountId: ctx.cashAccountId, amount: "15.00" },
      ],
    },
  });
}

async function mapped(localAccount: number) {
  const { rows } = await pool.query(
    "SELECT cloud_id FROM factory_edge_pc_record_map WHERE site_id = $1::uuid AND record_type = 'ledger_account' AND local_id = $2",
    [PC_KEY, localAccount]
  );
  return rows.map((r) => Number(r.cloud_id));
}

async function accountsNamed(name: string) {
  const { rows } = await pool.query(
    "SELECT id, code, account_type FROM ledger_accounts WHERE company_id = $1 AND name = $2 AND deleted_at IS NULL",
    [ctx.companyId, name]
  );
  return rows;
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

describe("PC offline ledger accounts: in the cloud", () => {
  it("holds every account for review, then creates it once on approval and posts the waiting entry", async () => {
    const envelope = accountEnvelope(`${PREFIX} Generator Fuel`);
    const held = await deliver(envelope);
    expect(held.status).toBe(409);
    expect(held.body).toMatchObject({ code: REVIEW, overridable: true });
    expect(held.body.detail.account).toMatchObject({ name: envelope.account.name, accountType: "Expense" });
    expect(await accountsNamed(envelope.account.name)).toEqual([]);
    expect((await expenseVoucher(envelope.localLedgerAccountId)).status).toBe(202);

    const approved = await deliver(envelope, REVIEW);
    expect(approved.status, JSON.stringify(approved.body)).toBe(200);
    expect(approved.body.outcome).toBe("cloud-applied");
    const [account] = await accountsNamed(envelope.account.name);
    expect(account).toMatchObject({ id: Number(approved.body.cloudRef), code: envelope.account.code });
    expect(await mapped(envelope.localLedgerAccountId)).toEqual([account.id]);
    expect((await deliver(envelope, REVIEW)).body).toMatchObject({ replayed: true, cloudRef: account.id });

    const posted = await expenseVoucher(envelope.localLedgerAccountId);
    expect(posted.status, JSON.stringify(posted.body)).toBe(200);
    const lines = await pool.query(
      "SELECT ledger_account_id FROM voucher_entries WHERE voucher_id = $1 AND debit_amount > 0",
      [Number(posted.body.cloudRef)]
    );
    expect(lines.rows.map((r) => Number(r.ledger_account_id))).toEqual([account.id]);
  });

  it("derives a code from the name when the PC's code is already used in the cloud", async () => {
    const holder = accountEnvelope(`${PREFIX} Code Holder`);
    expect((await deliver(holder, REVIEW)).status).toBe(200);
    const clash = accountEnvelope(`${PREFIX} Workshop Tools`, { code: holder.account.code });
    const res = await deliver(clash, REVIEW);
    expect(res.status, JSON.stringify(res.body)).toBe(200);
    const [account] = await accountsNamed(clash.account.name);
    expect(account.code).not.toBe(holder.account.code);
  });

  it("keeps an approval the account rules refuse held, and approves it as an existing account of the same type", async () => {
    const existing = accountEnvelope(`${PREFIX} Office Rent`);
    const existingId = Number((await deliver(existing, REVIEW)).body.cloudRef);

    const sameName = accountEnvelope(`${PREFIX} Office Rent`);
    const held = await deliver(sameName);
    expect(held.body.detail.candidates).toEqual(
      expect.arrayContaining([expect.objectContaining({ ledgerAccountId: existingId })])
    );
    const refused = await deliver(sameName, REVIEW);
    expect(refused.status).toBe(409);
    expect(refused.body).toMatchObject({ code: "PHASE9_LEDGER_ACCOUNT_CREATE_REFUSED", overridable: false });

    const merged = await deliver(sameName, REVIEW, { mergeInto: existingId });
    expect(merged.status, JSON.stringify(merged.body)).toBe(200);
    expect(merged.body).toMatchObject({ outcome: "already-present", cloudRef: existingId });
    expect(await mapped(sameName.localLedgerAccountId)).toEqual([existingId]);
    expect(await accountsNamed(existing.account.name)).toHaveLength(1);

    const otherType = accountEnvelope(`${PREFIX} Rent Income`, { accountType: "Income" });
    const mismatch = await deliver(otherType, REVIEW, { mergeInto: existingId });
    expect(mismatch.body).toMatchObject({ code: "PHASE9_LEDGER_ACCOUNT_MERGE_TYPE_MISMATCH", overridable: false });
    const withOpening = accountEnvelope(`${PREFIX} Rent Prepaid`, {
      openingBalance: "20.00",
      openingBalanceSide: "Dr",
    });
    const opening = await deliver(withOpening, REVIEW, { mergeInto: existingId });
    expect(opening.body).toMatchObject({ code: "PHASE9_LEDGER_ACCOUNT_MERGE_OPENING_BALANCE", overridable: false });
    // A merge is taken only with the review approval.
    expect((await deliver(accountEnvelope(`${PREFIX} No Approval`), undefined, { mergeInto: existingId })).status).toBe(
      400
    );
  });

  it("refuses bad evidence: a parent made on the PC, an unknown side", () => {
    expect(() => accountEnvelope(`${PREFIX} Child`, { parentId: 1_000_000_001 })).toThrow(
      "PHASE9_LEDGER_ACCOUNT_EVIDENCE_INVALID"
    );
    expect(() => accountEnvelope(`${PREFIX} Side`, { openingBalanceSide: "X" as "Dr" })).toThrow(
      "PHASE9_LEDGER_ACCOUNT_EVIDENCE_INVALID"
    );
  });
});

describe("PC offline ledger accounts: on the PC", () => {
  let admin: Client;
  let local: Client;

  beforeAll(async () => {
    admin = new Client({ connectionString: process.env.DATABASE_URL, ssl: false });
    await admin.connect();
    await admin.query("DROP DATABASE IF EXISTS pcsync_local_account_test WITH (FORCE)");
    await admin.query("CREATE DATABASE pcsync_local_account_test");
    const url = databaseUrlFor(defined(process.env.DATABASE_URL, "DATABASE_URL"), "pcsync_local_account_test");
    applyMigrations(url);
    local = new Client({ connectionString: url, ssl: false });
    await local.connect();
    await prepareLocalDatabase(local, loadPcSyncPolicy().redact ?? {});
    await local.query("INSERT INTO companies (id, code, name) VALUES (7, 'PC7', 'PC Company')");
  }, 120_000);

  afterAll(async () => {
    delete process.env.OFFLINE_PC_LOCAL_MODE;
    await local?.end().catch(() => undefined);
    await admin?.query("DROP DATABASE IF EXISTS pcsync_local_account_test WITH (FORCE)").catch(() => undefined);
    await admin?.end().catch(() => undefined);
  });

  it("records the account in its own transaction and refuses a foreign-currency opening", async () => {
    const pcDb = drizzle(local, { schema });
    const pcActor = { userId: "pc-user", username: "pc.clerk" };
    const create = (input: Pick<InsertLedgerAccount, "name"> & Partial<InsertLedgerAccount>) =>
      pcDb.transaction(async (tx) => {
        const row = await createLedgerAccountTx(tx, { companyId: 7, accountType: "Expense", ...input }, pcActor);
        await capturePcLedgerAccountCreateTx(tx, row, pcActor);
        return row;
      });
    process.env.OFFLINE_PC_LOCAL_MODE = "entry";
    try {
      const created = await create({ name: "Diesel" });
      expect(created.id).toBeGreaterThanOrEqual(1_000_000_000);
      const { rows } = await local.query("SELECT kind, local_ref, envelope FROM pc_local.outbox");
      expect(rows).toHaveLength(1);
      expect(rows[0]).toMatchObject({ kind: "ledger_account.create.v1", local_ref: created.id });
      expect(rows[0].envelope).toMatchObject({
        localLedgerAccountId: created.id,
        account: { name: "Diesel", code: created.code, accountType: "Expense", parentId: null },
      });
      await expect(
        create({ name: "Euro Float", openingBalanceNativeAmount: "10", openingBalanceCurrency: "CFA" })
      ).rejects.toThrow("OFFLINE_PC_LOCAL_CHANGE_NOT_SUPPORTED");
      expect((await local.query("SELECT 1 FROM ledger_accounts WHERE name = 'Euro Float'")).rowCount).toBe(0);
    } finally {
      delete process.env.OFFLINE_PC_LOCAL_MODE;
    }
  });

  it("refuses the entries naming a held account when it is discarded on the PC", async () => {
    await local.query("DELETE FROM pc_local.outbox");
    const envelope = accountEnvelope(`${PREFIX} Discarded Account`);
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
            env === null ? null : REVIEW,
            env !== null,
          ]
        )
      ).rows[0].operation_id as string;
    const held = await add("conflict", "ledger_account.create.v1", {}, envelope);
    const journal = await add("waiting", "voucher.journal.v1", {
      entries: [{ ledgerAccountId: envelope.localLedgerAccountId }],
    });
    const unrelated = await add("pending", "voucher.journal.v1", { entries: [{ ledgerAccountId: 42 }] });
    expect(await resolveConflict(local, null, held, "discard")).toEqual({
      discarded: true,
      dependentsRefused: 1,
    });
    const { rows } = await local.query("SELECT operation_id, status, code FROM pc_local.outbox");
    const byId = new Map(rows.map((r) => [r.operation_id, [r.status, r.code]]));
    expect(byId.get(journal)).toEqual(["refused", "PC_SYNC_NAMES_DISCARDED_ACCOUNT"]);
    expect(byId.get(unrelated)).toEqual(["pending", null]);
    await local.query("DELETE FROM pc_local.outbox");
  });
});
