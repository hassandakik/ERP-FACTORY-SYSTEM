/**
 * An intercompany write changes the other company's books in the same request.
 * The realtime write signal used to tell only the acting company; the posting
 * code now records each company it wrote (`noteRealtimeCompanyWrite`) and the
 * signal sends the same invalidation to each of them after a successful
 * response. Observed end to end: a real Express app, real database awaits
 * between the request start and the note, and a second instance's relay
 * listening on the shared NOTIFY channel.
 */
import { createServer, type Server } from "node:http";
import express from "express";
import pg from "pg";
import request from "supertest";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

import { noteRealtimeCompanyWrite } from "../server/lib/realtimeWriteScope";
import { startRealtimeBroadcastRelay, type RealtimeBroadcastRelay } from "../server/lib/realtimeBroadcastRelay";
import { registerWriteInvalidationSignal } from "../server/routes/writeInvalidationSignal";
import { closeWS, setupWS } from "../server/wsServer";
import type { BroadcastOptions } from "../server/wsServerHelpers";

let pool: pg.Pool;
let wsHost: Server;
let otherInstance: RealtimeBroadcastRelay;
const received: Array<{ message: unknown; options: BroadcastOptions }> = [];

function appActingAs(companyId: number) {
  const app = express();
  app.use(express.json());
  app.use((req, _res, next) => {
    (req as unknown as { session: object }).session = { currentCompanyId: companyId, userId: "u-1" };
    next();
  });
  registerWriteInvalidationSignal(app);
  app.post("/api/vouchers/intercompany-demo", async (req, res) => {
    await pool.query("SELECT pg_sleep(0.01)");
    noteRealtimeCompanyWrite(companyId);
    for (const id of req.body.counterpartCompanyIds as number[]) {
      await pool.query("SELECT 1");
      noteRealtimeCompanyWrite(id);
    }
    res.status(req.body.fail ? 409 : 200).json({ ok: !req.body.fail });
  });
  return app;
}

beforeAll(async () => {
  pool = new pg.Pool({ connectionString: process.env.DATABASE_URL, max: 4 });
  wsHost = createServer();
  setupWS(wsHost, undefined, { relayPool: pool });
  otherInstance = startRealtimeBroadcastRelay({
    pool,
    onRemoteBroadcast: (data, options) => received.push({ message: JSON.parse(data), options }),
  });
  await vi.waitFor(() => expect(otherInstance.isReady()).toBe(true));
});

afterAll(async () => {
  await otherInstance.stop();
  await closeWS();
  await pool.end();
});

describe("realtime invalidation for the counterpart company", () => {
  it("tells the acting company and each counterpart company once", async () => {
    received.length = 0;
    const response = await request(appActingAs(11))
      .post("/api/vouchers/intercompany-demo")
      .send({ counterpartCompanyIds: [12, 12] });
    expect(response.status).toBe(200);

    await vi.waitFor(() => expect(received).toHaveLength(2));
    await new Promise((resolve) => setTimeout(resolve, 200));
    expect(received.map(({ options }) => options.companyId)).toEqual([11, 12]);
    expect(received[0].message).toEqual(received[1].message);
    expect(received[1].message).toMatchObject({ type: "invalidate" });
  });

  it("tells nobody when the write was refused", async () => {
    received.length = 0;
    const response = await request(appActingAs(11))
      .post("/api/vouchers/intercompany-demo")
      .send({ counterpartCompanyIds: [12], fail: true });
    expect(response.status).toBe(409);
    await new Promise((resolve) => setTimeout(resolve, 300));
    expect(received).toEqual([]);
  });
});
