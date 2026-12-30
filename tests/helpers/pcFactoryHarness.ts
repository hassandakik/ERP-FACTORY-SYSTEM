/**
 * Full offline mode (Phase E) test harness: a cloud company and a PC holding
 * its copy, with the PC's local server in entry mode, for proving factory
 * requests made on the PC replay in the cloud (`factory.request.v1`).
 *
 * `setup` runs before the PC's copy is taken (seed the cloud rows the screens
 * need there). The PC's requests go through the real local guard on its own
 * database; `deliver` hands an entry to the cloud's PC sync route.
 */
import { randomUUID } from "node:crypto";
import express from "express";
import session from "express-session";
import request from "supertest";
import { pool } from "../../server/db";
import { createHttpApp } from "../../server/httpApp";
import { registerRoutes } from "../../server/routes";
import { setReplayApp } from "../../server/offline/factoryReplay/injectRequest";
import { makePcLocalReadOnlyGuard } from "../../server/offline/pcLocal/localReadOnlyGuard";
import type { Phase9FactoryRequestPayload } from "../../server/edge/factoryRequestEnvelope.mjs";
import { createPcLocalCompanyCopy, type PcLocalCopy } from "./pcLocalCompanyCopy";
import { cleanupTestData, closeTestServer, seedTestData, type TestContext } from "../setup";

export const FACTORY_REQUEST_KIND = "factory.request.v1";

export interface PcFactoryHarness {
  ctx: TestContext;
  cloud: ReturnType<typeof request.agent>;
  pc: ReturnType<typeof request.agent>;
  copy: PcLocalCopy;
  deviceId: string;
  pcKey: string;
  /** The PC's pending entries, oldest first. */
  outbox(): Promise<Phase9FactoryRequestPayload[]>;
  /** Empties the PC's outbox (after the test delivered what it needs). */
  clearOutbox(): Promise<void>;
  deliver(envelope: Phase9FactoryRequestPayload, override?: string): Promise<request.Response>;
  /** Delivers every pending entry in order; fails on the first that does not apply. */
  deliverAll(): Promise<request.Response[]>;
  /** The cloud id a PC row became. */
  cloudIdOf(localId: number): Promise<number | null>;
  close(): Promise<void>;
}

export async function createPcFactoryHarness(
  prefix: string,
  databaseName: string,
  setup: (ctx: TestContext) => Promise<void> = async () => undefined
): Promise<PcFactoryHarness> {
  process.env.OFFLINE_PC_SYNC_ENABLED = "1";
  process.env.OFFLINE_BROWSER_SYNC_ENABLED = "1";
  const deviceId = randomUUID();
  const pcKey = randomUUID();
  const ctx = await seedTestData(prefix);
  await pool.query(
    `UPDATE user_company_roles SET role = 'Admin', can_delete_records = true, can_sell_negative_stock = true
      WHERE user_id = $1 AND company_id = $2`,
    [ctx.userId, ctx.companyId]
  );
  await setup(ctx);
  const cloud = request.agent(ctx.app);
  await cloud.post("/api/auth/login").send({ username: `${prefix}_testuser`, password: "testpassword123" });
  await cloud.post("/api/auth/set-company").send({ companyId: ctx.companyId });

  const copy = await createPcLocalCompanyCopy(databaseName, ctx.companyId, [ctx.userId]);
  const pcApp = createHttpApp();
  pcApp.use(express.json());
  pcApp.use(session({ secret: "pc-local-test", resave: false, saveUninitialized: false, cookie: { secure: false } }));
  pcApp.use(
    makePcLocalReadOnlyGuard(
      { OFFLINE_PC_LOCAL_MODE: "entry" },
      async () => ({
        query: (text: string, values?: unknown[]) => copy.local.query(text, values as unknown[]),
        release: () => undefined,
      }),
      () => copy.lease()
    )
  );
  const pcServer = await registerRoutes(pcApp);
  // Replays go to the cloud's app, never to the PC's.
  setReplayApp(ctx.app);
  const pc = request.agent(pcApp);
  await pc.post("/api/auth/login").send({ username: `${prefix}_testuser`, password: "testpassword123" });
  await pc.post("/api/auth/set-company").send({ companyId: ctx.companyId });

  const harness: PcFactoryHarness = {
    ctx,
    cloud,
    pc,
    copy,
    deviceId,
    pcKey,
    async outbox() {
      return (
        await copy.local.query("SELECT envelope FROM pc_local.outbox WHERE status = 'pending' ORDER BY id")
      ).rows.map((row) => row.envelope as Phase9FactoryRequestPayload);
    },
    async clearOutbox() {
      await copy.local.query("DELETE FROM pc_local.outbox");
    },
    async deliver(envelope, override) {
      if (envelope.bodyFile) {
        // As the sync process does: the bytes first, then the entry that names them.
        const kept = await copy.local.query(
          "SELECT content FROM pc_local.request_files WHERE operation_id = $1::uuid",
          [envelope.requestId]
        );
        const sent = await cloud
          .post("/api/offline/pc-sync/files")
          .set("content-type", "application/octet-stream")
          .set("x-pc-sync-device-id", deviceId)
          .set("x-file-sha256", envelope.bodyFile.sha256)
          .send(kept.rows[0].content as Buffer);
        if (sent.status !== 200) return sent;
      }
      return cloud.post("/api/offline/pc-sync/operations").send({
        deviceId,
        pcKey,
        operationId: envelope.requestId,
        kind: FACTORY_REQUEST_KIND,
        localRef: envelope.localRef,
        capturedAt: new Date().toISOString(),
        envelope,
        ...(override ? { override } : {}),
      });
    },
    async deliverAll() {
      const out: request.Response[] = [];
      for (const envelope of await harness.outbox()) {
        const res = await harness.deliver(envelope);
        out.push(res);
        if (res.status !== 200)
          throw new Error(`entry ${envelope.route} not applied: ${res.status} ${JSON.stringify(res.body)}`);
      }
      await harness.clearOutbox();
      return out;
    },
    async cloudIdOf(localId) {
      const { rows } = await pool.query(
        "SELECT cloud_id FROM factory_edge_pc_record_map WHERE site_id = $1::uuid AND local_id = $2",
        [pcKey, localId]
      );
      return rows.length ? Number(rows[0].cloud_id) : null;
    },
    async close() {
      delete process.env.OFFLINE_PC_SYNC_ENABLED;
      delete process.env.OFFLINE_BROWSER_SYNC_ENABLED;
      pcServer.close();
      await copy.close();
      await pool.query("ALTER TABLE factory_edge_applied_events DISABLE TRIGGER USER");
      await pool.query("DELETE FROM factory_edge_applied_events WHERE site_id = $1::uuid", [deviceId]);
      await pool.query("ALTER TABLE factory_edge_applied_events ENABLE TRIGGER USER");
      await pool.query("ALTER TABLE factory_edge_staged_files DISABLE TRIGGER USER");
      await pool.query("DELETE FROM factory_edge_staged_files WHERE site_id = $1::uuid", [deviceId]);
      await pool.query("ALTER TABLE factory_edge_staged_files ENABLE TRIGGER USER");
      await pool.query("ALTER TABLE factory_edge_pc_record_map DISABLE TRIGGER USER");
      await pool.query("DELETE FROM factory_edge_pc_record_map WHERE site_id = $1::uuid", [pcKey]);
      await pool.query("ALTER TABLE factory_edge_pc_record_map ENABLE TRIGGER USER");
      await pool.query("DELETE FROM factory_edge_pc_row_digests WHERE site_id = $1::uuid", [pcKey]);
      await cleanupTestData(prefix);
      closeTestServer();
    },
  };
  return harness;
}
