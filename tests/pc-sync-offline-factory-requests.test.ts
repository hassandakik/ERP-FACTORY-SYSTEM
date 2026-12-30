/**
 * Full offline mode (Phase E): factory requests made on a PC offline, replayed
 * in the cloud through the live route (`factory.request.v1`).
 *
 * The PC is a disposable database holding the company's copy. Proves, with a
 * factory POS sale: the PC records the request and the rows it changed in the
 * same transaction as the route's writes, and records nothing for a refused
 * request or a factory write that is not offline (423); the cloud replays the
 * request once through the live route and files the PC's new row; a later edit
 * naming the PC's sale by its local id reaches the cloud's sale; an edit of a
 * sale changed in the cloud meanwhile is held until approved; a request naming
 * a PC row not filed yet waits; a route that is not offline is refused.
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { randomUUID } from "node:crypto";
import express from "express";
import session from "express-session";
import request from "supertest";
import { pool } from "../server/db";
import { createHttpApp } from "../server/httpApp";
import { registerRoutes } from "../server/routes";
import { setReplayApp } from "../server/offline/factoryReplay/injectRequest";
import { makePcLocalReadOnlyGuard } from "../server/offline/pcLocal/localReadOnlyGuard";
import type { Phase9FactoryRequestPayload } from "../server/edge/factoryRequestEnvelope.mjs";
import { createPcLocalCompanyCopy, type PcLocalCopy } from "./helpers/pcLocalCompanyCopy";
import { cleanupTestData, closeTestServer, seedTestData, type TestContext } from "./setup";
import { defined } from "@shared/defined";

const PREFIX = "pcfactreq";
const DEVICE = randomUUID();
const PC_KEY = randomUUID();
const KIND = "factory.request.v1";
const CHANGED = "PHASE9_FACTORY_ROW_CHANGED";
let ctx: TestContext;
let cloud: ReturnType<typeof request.agent>;
let pcAgent: ReturnType<typeof request.agent>;
let pc: PcLocalCopy;
let pcServer: { close?: () => void } | undefined;
let daybookEntryId: number;
const today = () => new Date().toISOString().slice(0, 10);

function sale(quantity: number, notes: string | null = null) {
  return {
    locationId: ctx.locationId,
    cashAccountId: ctx.cashAccountId,
    currencyCode: "USD",
    paymentType: "CASH",
    txDate: today(),
    notes,
    items: [{ productName: `${PREFIX} bale`, quantity, unitPrice: "15.00" }],
  };
}

async function outbox(): Promise<Array<{ kind: string; local_ref: number; envelope: Phase9FactoryRequestPayload }>> {
  return (await pc.local.query("SELECT kind, local_ref, envelope FROM pc_local.outbox ORDER BY id")).rows;
}

function deliver(envelope: Phase9FactoryRequestPayload, override?: string) {
  return cloud.post("/api/offline/pc-sync/operations").send({
    deviceId: DEVICE,
    pcKey: PC_KEY,
    operationId: envelope.requestId,
    kind: KIND,
    localRef: envelope.localRef,
    capturedAt: new Date().toISOString(),
    envelope,
    ...(override ? { override } : {}),
  });
}

async function cloudSale(id: number) {
  const { rows } = await pool.query(
    "SELECT total_amount::numeric AS total, notes, company_id FROM factory_pos_sales WHERE id = $1",
    [id]
  );
  return rows[0] as { total: string; notes: string | null; company_id: number } | undefined;
}

async function filed(localId: number) {
  const { rows } = await pool.query(
    "SELECT record_type, cloud_id FROM factory_edge_pc_record_map WHERE site_id = $1::uuid AND local_id = $2",
    [PC_KEY, localId]
  );
  return rows[0] as { record_type: string; cloud_id: number } | undefined;
}

beforeAll(async () => {
  process.env.OFFLINE_PC_SYNC_ENABLED = "1";
  process.env.OFFLINE_BROWSER_SYNC_ENABLED = "1";
  ctx = await seedTestData(PREFIX);
  cloud = request.agent(ctx.app);
  await cloud.post("/api/auth/login").send({ username: `${PREFIX}_testuser`, password: "testpassword123" });
  await cloud.post("/api/auth/set-company").send({ companyId: ctx.companyId });

  daybookEntryId = Number(
    (
      await pool.query(
        `INSERT INTO factory_daybook_entries (company_id, tx_date, tx_type, description, amount_currency, amount_usd)
         VALUES ($1, $2, 'EXPENSE', $3, '12.00', '12.00') RETURNING id`,
        [ctx.companyId, today(), `${PREFIX} daybook`]
      )
    ).rows[0].id
  );
  pc = await createPcLocalCompanyCopy("pcsync_local_factory_req_test", ctx.companyId, [ctx.userId]);
  const pcApp = createHttpApp();
  pcApp.use(express.json());
  pcApp.use(session({ secret: "pc-local-test", resave: false, saveUninitialized: false, cookie: { secure: "auto" } }));
  pcApp.use(
    makePcLocalReadOnlyGuard(
      { OFFLINE_PC_LOCAL_MODE: "entry" },
      async () => ({
        query: (text: string, values?: unknown[]) => pc.local.query(text, values as unknown[]),
        release: () => undefined,
      }),
      () => pc.lease()
    )
  );
  pcServer = (await registerRoutes(pcApp)) as { close?: () => void };
  // Replays go to the cloud's app, never to the PC's.
  setReplayApp(ctx.app);
  pcAgent = request.agent(pcApp);
  await pcAgent.post("/api/auth/login").send({ username: `${PREFIX}_testuser`, password: "testpassword123" });
  await pcAgent.post("/api/auth/set-company").send({ companyId: ctx.companyId });
}, 300_000);

afterAll(async () => {
  delete process.env.OFFLINE_PC_SYNC_ENABLED;
  delete process.env.OFFLINE_BROWSER_SYNC_ENABLED;
  pcServer?.close?.();
  await pc?.close();
  await pool.query("ALTER TABLE factory_edge_applied_events DISABLE TRIGGER USER");
  await pool.query("DELETE FROM factory_edge_applied_events WHERE site_id = $1::uuid", [DEVICE]);
  await pool.query("ALTER TABLE factory_edge_applied_events ENABLE TRIGGER USER");
  await pool.query("ALTER TABLE factory_edge_pc_record_map DISABLE TRIGGER USER");
  await pool.query("DELETE FROM factory_edge_pc_record_map WHERE site_id = $1::uuid", [PC_KEY]);
  await pool.query("ALTER TABLE factory_edge_pc_record_map ENABLE TRIGGER USER");
  await pool.query("DELETE FROM factory_edge_pc_row_digests WHERE site_id = $1::uuid", [PC_KEY]);
  await cleanupTestData(PREFIX);
  closeTestServer();
}, 120_000);

describe("PC offline factory requests", () => {
  let localSaleId: number;
  let cloudSaleId: number;

  it("records a factory POS sale with its rows; the cloud replays it once, translates later edits and holds clashes", async () => {
    const res = await pcAgent.post("/api/factory/pos/sale").set("x-client-date", today()).send(sale(2));
    expect(res.status, JSON.stringify(res.body)).toBe(200);
    const entries = await outbox();
    expect(entries).toHaveLength(1);
    const envelope = entries[0].envelope;
    expect(envelope).toMatchObject({ kind: KIND, method: "POST", route: "/api/factory/pos/sale", localRefs: [] });
    const saleInsert = defined(
      envelope.writes.find((w) => w.table === "factory_pos_sales" && w.op === "I"),
      "saleInsert"
    );
    expect(saleInsert).toBeTruthy();
    localSaleId = Number(saleInsert.key.id);
    expect(localSaleId).toBeGreaterThanOrEqual(1_000_000_000);
    // The entry's reference is the first row the request inserted.
    expect(entries[0].local_ref).toBe(
      Number(
        defined(
          envelope.writes.find((w) => w.op === "I"),
          'writes entry "I"'
        ).key.id
      )
    );
    const localRow = await pc.local.query("SELECT total_amount::numeric AS t FROM factory_pos_sales WHERE id = $1", [
      localSaleId,
    ]);
    expect(Number(localRow.rows[0].t)).toBe(30);

    const first = await deliver(envelope);
    expect(first.status, JSON.stringify(first.body)).toBe(200);
    const mapping = defined(await filed(localSaleId), "mapping");
    expect(mapping?.record_type).toBe("row:factory_pos_sales");
    cloudSaleId = Number(mapping.cloud_id);
    expect(cloudSaleId).toBeLessThan(1_000_000_000);
    expect(await cloudSale(cloudSaleId)).toMatchObject({ company_id: ctx.companyId });
    expect(Number(defined(await cloudSale(cloudSaleId), "(await cloudSale(cloudSaleId))").total)).toBe(30);
    expect((await deliver(envelope)).body).toMatchObject({ replayed: true });
    const { rows } = await pool.query("SELECT count(*)::int AS n FROM factory_pos_sales WHERE company_id = $1", [
      ctx.companyId,
    ]);
    expect(rows[0].n).toBe(1);

    // A later edit naming the PC's own sale id reaches the cloud's sale.
    // (One case: the suite clears posting markers between cases.)
    await pc.local.query("DELETE FROM pc_local.outbox");
    const edit = await pcAgent.put(`/api/factory/pos/sales/${localSaleId}`).set("x-client-date", today()).send(sale(3));
    expect(edit.status, JSON.stringify(edit.body)).toBe(200);
    const [editEntry] = await outbox();
    expect(editEntry.envelope).toMatchObject({ route: "/api/factory/pos/sales/:id", localRefs: [localSaleId] });
    const delivered = await deliver(editEntry.envelope);
    expect(delivered.status, JSON.stringify(delivered.body)).toBe(200);
    expect(Number(defined(await cloudSale(cloudSaleId), "(await cloudSale(cloudSaleId))").total)).toBe(45);

    // An edit of a sale changed in the cloud meanwhile is held until approved.
    await pc.local.query("DELETE FROM pc_local.outbox");
    // Someone changes the sale in the cloud before the PC's next edit arrives.
    await pool.query("UPDATE factory_pos_sales SET notes = 'changed in the cloud' WHERE id = $1", [cloudSaleId]);
    const clash = await pcAgent
      .put(`/api/factory/pos/sales/${localSaleId}`)
      .set("x-client-date", today())
      .send(sale(4));
    expect(clash.status, JSON.stringify(clash.body)).toBe(200);
    const [clashEntry] = await outbox();
    const held = await deliver(clashEntry.envelope);
    expect(held.status).toBe(409);
    expect(held.body).toMatchObject({ code: CHANGED, overridable: true });
    expect(Number(defined(await cloudSale(cloudSaleId), "(await cloudSale(cloudSaleId))").total)).toBe(45);
    const approved = await deliver(clashEntry.envelope, CHANGED);
    expect(approved.status, JSON.stringify(approved.body)).toBe(200);
    expect(Number(defined(await cloudSale(cloudSaleId), "(await cloudSale(cloudSaleId))").total)).toBe(60);

    // Cancelling the PC's sale cancels the cloud's.
    await pc.local.query("DELETE FROM pc_local.outbox");
    const cancel = await pcAgent.delete(`/api/factory/pos/sales/${localSaleId}`).set("x-client-date", today());
    expect(cancel.status, JSON.stringify(cancel.body)).toBe(200);
    const [cancelEntry] = await outbox();
    expect(cancelEntry.envelope).toMatchObject({ method: "DELETE", route: "/api/factory/pos/sales/:id" });
    const cancelled = await deliver(cancelEntry.envelope);
    expect(cancelled.status, JSON.stringify(cancelled.body)).toBe(200);
    const after = await pool.query("SELECT status FROM factory_pos_sales WHERE id = $1", [cloudSaleId]);
    expect(after.rows[0]?.status ?? "removed").not.toBe("COMPLETED");
  });

  it("edits and deletes a daybook entry the PC copied from the cloud", async () => {
    await pc.local.query("DELETE FROM pc_local.outbox");
    const edit = await pcAgent
      .put(`/api/factory/daybook/${daybookEntryId}`)
      .set("x-client-date", today())
      .send({ reason: "typo", description: `${PREFIX} daybook edited` });
    expect(edit.status, JSON.stringify(edit.body)).toBe(200);
    const [editEntry] = await outbox();
    expect(editEntry.envelope.localRefs).toEqual([]);
    const applied = await deliver(editEntry.envelope);
    expect(applied.status, JSON.stringify(applied.body)).toBe(200);
    const edited = await pool.query("SELECT description FROM factory_daybook_entries WHERE id = $1", [daybookEntryId]);
    expect(edited.rows[0].description).toBe(`${PREFIX} daybook edited`);

    await pc.local.query("DELETE FROM pc_local.outbox");
    const removed = await pcAgent.delete(`/api/factory/daybook/entry/${daybookEntryId}`).set("x-client-date", today());
    expect(removed.status, JSON.stringify(removed.body)).toBe(200);
    const [removeEntry] = await outbox();
    expect(removeEntry.envelope).toMatchObject({ method: "DELETE", route: "/api/factory/daybook/entry/:id" });
    const removeApplied = await deliver(removeEntry.envelope);
    expect(removeApplied.status, JSON.stringify(removeApplied.body)).toBe(200);
    const pcRow = await pc.local.query("SELECT 1 FROM factory_daybook_entries WHERE id = $1", [daybookEntryId]);
    const cloudRow = await pool.query("SELECT 1 FROM factory_daybook_entries WHERE id = $1", [daybookEntryId]);
    // The cloud's entry ends as the PC's did.
    expect(cloudRow.rows.length).toBe(pcRow.rows.length);
  });

  it("records nothing for a refused request or a factory write that is not offline", async () => {
    await pc.local.query("DELETE FROM pc_local.outbox");
    const before = await pc.local.query("SELECT count(*)::int AS n FROM factory_pos_sales");
    const refused = await pcAgent.post("/api/factory/pos/sale").send({ ...sale(1), items: [] });
    expect(refused.status).toBe(400);
    const notOffline = await pcAgent.post("/api/factory/shipping-containers/track-now").send({ name: "x" });
    expect(notOffline.status).toBe(423);
    expect(notOffline.body).toEqual({ code: "OFFLINE_PC_LOCAL_READ_ONLY" });
    expect(await outbox()).toEqual([]);
    const after = await pc.local.query("SELECT count(*)::int AS n FROM factory_pos_sales");
    expect(after.rows[0].n).toBe(before.rows[0].n);
  });

  it("makes a request naming a PC row not filed yet wait, and refuses a route that is not offline", async () => {
    const res = await pcAgent.post("/api/factory/pos/sale").set("x-client-date", today()).send(sale(1));
    expect(res.status).toBe(200);
    const [entry] = await outbox();
    const waiting = await deliver({ ...entry.envelope, requestId: randomUUID(), localRefs: [1_999_999_001] });
    expect(waiting.status).toBe(202);
    expect(waiting.body).toMatchObject({ code: "PHASE9_PC_RECORD_NOT_YET_SYNCED" });
    const notOffline = await deliver({
      ...entry.envelope,
      requestId: randomUUID(),
      route: "/api/factory/shipping-containers/track-now",
      path: "/api/factory/shipping-containers/track-now",
    });
    expect(notOffline.status).toBe(409);
    expect(notOffline.body).toMatchObject({ code: "PHASE9_FACTORY_ROUTE_NOT_OFFLINE", overridable: false });
  });

  it("retries a replay the person's request rate refused instead of holding it", async () => {
    await pc.local.query("DELETE FROM pc_local.outbox");
    const res = await pcAgent.post("/api/factory/pos/sale").set("x-client-date", today()).send(sale(1));
    expect(res.status).toBe(200);
    const [entry] = await outbox();
    const limited = express();
    limited.use((_req, response) => response.status(429).json({ message: "Too many requests" }));
    setReplayApp(limited as typeof ctx.app);
    try {
      const retried = await deliver(entry.envelope);
      expect(retried.status).toBeGreaterThanOrEqual(500);
      expect(retried.body.code).not.toBe("PHASE9_FACTORY_REQUEST_REFUSED");
    } finally {
      setReplayApp(ctx.app);
    }
    const receipt = await pool.query(
      "SELECT 1 FROM factory_edge_applied_events WHERE site_id = $1::uuid AND operation_id = $2::uuid",
      [DEVICE, entry.envelope.requestId]
    );
    expect(receipt.rows).toHaveLength(0);
    const applied = await deliver(entry.envelope);
    expect(applied.status, JSON.stringify(applied.body)).toBe(200);
  });

  it("locks each compared row until the replay's transaction ends", async () => {
    const lockedId = Number(
      (
        await pool.query(
          `INSERT INTO factory_daybook_entries (company_id, tx_date, tx_type, description, amount_currency, amount_usd)
           VALUES ($1, $2, 'EXPENSE', $3, '1.00', '1.00') RETURNING id`,
          [ctx.companyId, today(), `${PREFIX} lock`]
        )
      ).rows[0].id
    );
    const holder = await pool.connect();
    const other = await pool.connect();
    try {
      await holder.query("BEGIN");
      const row = await holder.query("SELECT factory_edge_lock_row_json('factory_daybook_entries', $1::jsonb) AS r", [
        JSON.stringify({ id: lockedId }),
      ]);
      expect(row.rows[0].r).toBeTruthy();
      await other.query("BEGIN");
      await other.query("SET LOCAL lock_timeout = '300ms'");
      await expect(
        other.query("UPDATE factory_daybook_entries SET description = description WHERE id = $1", [lockedId])
      ).rejects.toThrow(/lock timeout/);
      await other.query("ROLLBACK");
    } finally {
      await holder.query("ROLLBACK").catch(() => undefined);
      holder.release();
      other.release();
    }
  });
});
