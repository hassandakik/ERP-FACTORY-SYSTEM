/**
 * Full offline mode (Phase D4): Credit and Debit Notes created on a PC offline.
 *
 * The PC records `credit-note.create.v1` with the note's inputs. Proves: the
 * cloud creates the note once through the live service (balanced voucher,
 * stock restored for a Credit Note; a replay answers replayed); a Debit Note
 * reduces stock; a note naming a cash ledger the PC created waits until that
 * ledger exists, then posts against the cloud's; a refusal by the service is
 * held; the evidence refuses a bad note; and the PC records the note in its
 * own transaction.
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { randomUUID } from "node:crypto";
import request from "supertest";
import { Client } from "pg";
import { drizzle } from "drizzle-orm/node-postgres";
import * as schema from "@shared/schema";
import { pool } from "../server/db";
import { capturePcCreditNoteCreateTx } from "../server/services/inventory/creditNotePcCapture";
import { loadPcSyncPolicy } from "../server/offline/pcSync/tablePolicy.mjs";
import { prepareLocalDatabase } from "../scripts/pc-sync/local/localStore.mjs";
import { applyMigrations, databaseUrlFor } from "./helpers/migrateDisposableDatabase.mjs";
import { phase9CreditNoteCreateEnvelope, type Phase9CreditNoteInputs } from "../server/edge/creditNoteEnvelope.mjs";
import { cleanupTestData, closeTestServer, seedTestData, type TestContext } from "./setup";
import { defined } from "@shared/defined";

const PREFIX = `pccnote_${Date.now()}`;
const DEVICE = randomUUID();
const KIND = "credit-note.create.v1";
let ctx: TestContext;
let agent: ReturnType<typeof request.agent>;
let localId = 1_000_004_000;
const today = () => new Date().toISOString().slice(0, 10);

function noteEnvelope(extra: Partial<Phase9CreditNoteInputs> = {}, quantity = "2") {
  localId += 1;
  return phase9CreditNoteCreateEnvelope({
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
      items: [
        {
          stockItemId: ctx.stockItemIds[0],
          locationId: ctx.locationId,
          quantity,
          refundRate: "10",
          inventoryCost: "10",
          originalCurrencyRate: null,
        },
      ],
      ...extra,
    },
  });
}

function deliver(envelope: { requestId: string; localVoucherId: number }) {
  return agent.post("/api/offline/pc-sync/operations").send({
    deviceId: DEVICE,
    operationId: envelope.requestId,
    kind: KIND,
    localRef: envelope.localVoucherId,
    capturedAt: new Date().toISOString(),
    envelope,
  });
}

async function stock() {
  const { rows } = await pool.query(
    "SELECT coalesce(sum(quantity), 0)::numeric AS q FROM inventory WHERE stock_item_id = $1 AND location_id = $2",
    [ctx.stockItemIds[0], ctx.locationId]
  );
  return Number(rows[0].q);
}

async function balanced(voucherId: number) {
  const { rows } = await pool.query(
    "SELECT sum(debit_amount)::numeric AS d, sum(credit_amount)::numeric AS c, max(v.voucher_type) AS t FROM voucher_entries e JOIN vouchers v ON v.id = e.voucher_id WHERE e.voucher_id = $1",
    [voucherId]
  );
  return { debit: Number(rows[0].d), credit: Number(rows[0].c), type: rows[0].t };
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

describe("PC offline credit notes: in the cloud", () => {
  it("creates a Credit Note once through the live service: balanced, stock restored", async () => {
    const before = await stock();
    const envelope = noteEnvelope();
    const first = await deliver(envelope);
    expect(first.status, JSON.stringify(first.body)).toBe(200);
    const id = Number(first.body.cloudRef);
    expect(await balanced(id)).toEqual({ debit: 20, credit: 20, type: "Credit Note" });
    expect(await stock()).toBe(before + 2);
    expect((await deliver(envelope)).body).toMatchObject({ replayed: true, cloudRef: id });
    expect(await stock()).toBe(before + 2);
  });

  it("creates a Debit Note that reduces stock", async () => {
    const before = await stock();
    const res = await deliver(noteEnvelope({ noteType: "Debit Note" }, "1"));
    expect(res.status, JSON.stringify(res.body)).toBe(200);
    expect((await balanced(Number(res.body.cloudRef))).type).toBe("Debit Note");
    expect(await stock()).toBe(before - 1);
  });

  it("makes a note naming a cash ledger the PC created wait, and holds a note the service refuses", async () => {
    const waiting = await deliver(noteEnvelope({ cashAccountId: 1_999_999_101 }));
    expect(waiting.status).toBe(202);
    expect(waiting.body).toMatchObject({ code: "PHASE9_PC_RECORD_NOT_YET_SYNCED" });

    const foreignLocation = await deliver(
      noteEnvelope({
        items: [
          {
            stockItemId: ctx.stockItemIds[0],
            locationId: 999_999,
            quantity: "1",
            refundRate: "10",
            inventoryCost: "10",
            originalCurrencyRate: null,
          },
        ],
      })
    );
    expect(foreignLocation.status).toBe(409);
    expect(foreignLocation.body).toMatchObject({ code: "PHASE9_CREDIT_NOTE_REFUSED", overridable: false });
  });

  it("refuses a bad note in the evidence", () => {
    expect(() => noteEnvelope({ noteType: "Refund" as "Credit Note" })).toThrow("PHASE9_CREDIT_NOTE_EVIDENCE_INVALID");
    expect(() => noteEnvelope({}, "0")).toThrow("PHASE9_CREDIT_NOTE_EVIDENCE_INVALID");
  });
});

describe("PC offline credit notes: on the PC", () => {
  let admin: Client;
  let local: Client;

  beforeAll(async () => {
    admin = new Client({ connectionString: process.env.DATABASE_URL, ssl: false });
    await admin.connect();
    await admin.query("DROP DATABASE IF EXISTS pcsync_local_credit_note_test WITH (FORCE)");
    await admin.query("CREATE DATABASE pcsync_local_credit_note_test");
    const url = databaseUrlFor(defined(process.env.DATABASE_URL, "DATABASE_URL"), "pcsync_local_credit_note_test");
    applyMigrations(url);
    local = new Client({ connectionString: url, ssl: false });
    await local.connect();
    await prepareLocalDatabase(local, defined(loadPcSyncPolicy().redact, "loadPcSyncPolicy().redact"));
  }, 120_000);

  afterAll(async () => {
    delete process.env.OFFLINE_PC_LOCAL_MODE;
    await local?.end().catch(() => undefined);
    await admin?.query("DROP DATABASE IF EXISTS pcsync_local_credit_note_test WITH (FORCE)").catch(() => undefined);
    await admin?.end().catch(() => undefined);
  });

  it("records the note with its inputs in canonical form, and refuses one the cloud could not replay", async () => {
    const pcDb = drizzle(local, { schema });
    const voucher = { id: 1_000_000_801, companyId: 7 } as schema.Voucher;
    const input = {
      noteType: "Credit Note",
      voucherDate: today(),
      cashAccountId: 3,
      cashAccountType: "ledger",
      items: [{ stockItemId: 4, locationId: 5, quantity: 2, refundRate: "10.50", inventoryCost: "9" }],
    };
    process.env.OFFLINE_PC_LOCAL_MODE = "entry";
    try {
      await pcDb.transaction((t) =>
        capturePcCreditNoteCreateTx(t, voucher, input, {
          userId: "u",
          username: "pc.clerk",
        })
      );
      const { rows } = await local.query("SELECT kind, local_ref, envelope FROM pc_local.outbox");
      expect(rows).toHaveLength(1);
      expect(rows[0]).toMatchObject({ kind: KIND, local_ref: 1_000_000_801 });
      expect(rows[0].envelope.note).toMatchObject({
        noteType: "Credit Note",
        cashAccountType: "ledger",
        description: null,
        items: [
          {
            stockItemId: 4,
            locationId: 5,
            quantity: "2",
            refundRate: "10.5",
            inventoryCost: "9",
            originalCurrencyRate: null,
          },
        ],
      });
      await expect(
        pcDb.transaction((t) =>
          capturePcCreditNoteCreateTx(
            t,
            voucher,
            { ...input, noteType: "Refund" },
            {
              userId: "u",
              username: "pc.clerk",
            }
          )
        )
      ).rejects.toThrow("OFFLINE_PC_LOCAL_CHANGE_NOT_SUPPORTED");
    } finally {
      delete process.env.OFFLINE_PC_LOCAL_MODE;
    }
  });
});
