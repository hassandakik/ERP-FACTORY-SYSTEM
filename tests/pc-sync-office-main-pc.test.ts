/**
 * Full offline mode, office main PC: several people work on one PC's copy.
 *
 * Proves: each person signs in through the cloud once and then without
 * internet; a password the cloud refuses stops working on the PC; what one
 * person makes can be used by another at once, offline; and each entry reaches
 * the cloud under its own maker's account.
 */
import { randomUUID } from "node:crypto";
import bcrypt from "bcryptjs";
import express from "express";
import session from "express-session";
import request from "supertest";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { pool } from "../server/db";
import { createHttpApp } from "../server/httpApp";
import { createPinnedDbScope } from "../server/lib/pinnedDbClient";
import { registerRoutes } from "../server/routes";
import { setReplayApp } from "../server/offline/factoryReplay/injectRequest";
import { makePcLocalReadOnlyGuard } from "../server/offline/pcLocal/localReadOnlyGuard";
import { makeOfficeSignIn } from "../server/offline/pcLocal/officeSignIn";
import { deliverOutbox } from "../scripts/pc-sync/local/deliverOutbox.mjs";
import { createPcFactoryHarness, type PcFactoryHarness } from "./helpers/pcFactoryHarness";

const PREFIX = "pcoffice";
const SECRET = "office-test-key";
const RANA = { username: `${PREFIX}_rana`, password: "rana-password-1" };
const NOT_USED = "!";
let h: PcFactoryHarness;
let ranaId: string;
let online = true;
let pcApp: ReturnType<typeof createHttpApp>;
let closeServer: () => void;

/** Node's fetch for the PC's calls to the cloud, answered by the cloud app of this test. */
const toCloud: typeof fetch = async (input, init) => {
  if (!online) throw new TypeError("fetch failed");
  const url = new URL(String(input));
  const headers = (init?.headers ?? {}) as Record<string, string>;
  const call =
    init?.method === "POST" ? request(h.ctx.app).post(url.pathname) : request(h.ctx.app).get(url.pathname + url.search);
  for (const [name, value] of Object.entries(headers)) call.set(name, value);
  const res = await (init?.body ? call.send(String(init.body)) : call);
  const answer = new Response(JSON.stringify(res.body), { status: res.status });
  for (const cookie of [res.headers["set-cookie"] ?? []].flat()) {
    answer.headers.append("set-cookie", cookie);
  }
  return answer;
};

/** Each sign-in comes from another PC of the office (sign-ins are limited per address). */
let officePc = 0;
const signIn = async (who: { username: string; password: string }) => {
  const agent = request.agent(pcApp);
  officePc += 1;
  const res = await agent.post("/api/auth/login").set("x-forwarded-for", `192.168.1.${officePc}`).send(who);
  if (res.status === 200) await agent.post("/api/auth/set-company").send({ companyId: h.ctx.companyId });
  return { agent, status: res.status };
};

const cloudClient = async (who: { username: string; password: string }) => {
  const agent = request.agent(h.ctx.app);
  await agent.post("/api/auth/login").send(who);
  const answer = (res: request.Response) => ({ status: res.status, body: res.body });
  return {
    get: async (path: string) => answer(await agent.get(path)),
    post: async (path: string, body?: unknown) => answer(await agent.post(path).send((body ?? {}) as object)),
  };
};

beforeAll(async () => {
  h = await createPcFactoryHarness(PREFIX, "pcsync_local_office_test", async (ctx) => {
    await pool.query("UPDATE companies SET company_type = 'factory' WHERE id = $1", [ctx.companyId]);
    ranaId = randomUUID();
    await pool.query("INSERT INTO users (id, username, password) VALUES ($1, $2, $3)", [
      ranaId,
      RANA.username,
      await bcrypt.hash(RANA.password, 4),
    ]);
    await pool.query("INSERT INTO user_company_roles (user_id, company_id, role) VALUES ($1, $2, 'Admin')", [
      ranaId,
      ctx.companyId,
    ]);
  });
  // As the first copy leaves it: she is on the PC, without a password.
  await h.copy.local.query("BEGIN");
  await h.copy.local.query("SET LOCAL session_replication_role = replica");
  await h.copy.local.query("INSERT INTO users SELECT * FROM jsonb_populate_record(NULL::users, $1::jsonb)", [
    JSON.stringify({
      ...(await pool.query("SELECT to_jsonb(u) AS u FROM users u WHERE id = $1", [ranaId])).rows[0].u,
      password: NOT_USED,
    }),
  ]);
  await h.copy.local.query(
    `INSERT INTO user_company_roles SELECT * FROM jsonb_populate_record(NULL::user_company_roles, $1::jsonb)
     ON CONFLICT DO NOTHING`,
    [
      JSON.stringify(
        (await pool.query("SELECT to_jsonb(r) AS r FROM user_company_roles r WHERE user_id = $1", [ranaId])).rows[0].r
      ),
    ]
  );
  await h.copy.local.query("UPDATE pc_local.state SET cloud_user_id = $1", [h.ctx.userId]);
  await h.copy.local.query("COMMIT");

  const connect = async () => Object.assign(h.copy.local, { release: () => undefined });
  pcApp = createHttpApp();
  pcApp.set("trust proxy", 1);
  pcApp.use(express.json());
  pcApp.use(session({ secret: "pc-office-test", resave: false, saveUninitialized: false, cookie: { secure: false } }));
  pcApp.use(makeOfficeSignIn({ cloudUrl: "https://cloud.test", secret: SECRET, connect, fetch: toCloud }));
  pcApp.use(makePcLocalReadOnlyGuard({ OFFLINE_PC_LOCAL_MODE: "entry" }, connect, () => h.copy.lease()));
  // Reads and sign-ins use the PC's copy too, as on a real PC (this process' own database is the cloud's).
  pcApp.use(async (req, res, next) => {
    if (req.method !== "GET" && !req.path.startsWith("/api/auth/")) return next();
    const client = await h.copy.lease();
    const scope = createPinnedDbScope(client);
    res.once("finish", scope.end);
    await scope.run(async () => next());
  });
  const server = await registerRoutes(pcApp);
  // Replays go to the cloud's app, never to a PC's.
  setReplayApp(h.ctx.app);
  closeServer = () => server.close();
}, 300_000);

afterAll(async () => {
  closeServer?.();
  await h?.close();
  if (ranaId) {
    await pool.query("DELETE FROM user_company_roles WHERE user_id = $1", [ranaId]).catch(() => undefined);
    await pool.query("DELETE FROM users WHERE id = $1", [ranaId]).catch(() => undefined);
  }
}, 120_000);

describe("office main PC", () => {
  it("lets a person in without internet only after they signed in here once", async () => {
    online = false;
    expect((await signIn(RANA)).status).toBe(401);
    online = true;
    expect((await signIn(RANA)).status).toBe(200);
    online = false;
    expect((await signIn(RANA)).status).toBe(200);
    expect((await signIn({ ...RANA, password: "wrong" })).status).toBe(401);
    const kept = await h.copy.local.query("SELECT sealed_cookie FROM pc_local.cloud_sessions WHERE user_id = $1", [
      ranaId,
    ]);
    expect(kept.rows[0].sealed_cookie).not.toContain("connect.sid");
  });

  it("shows one person's work to the others at once and delivers each under their own name", async () => {
    online = false;
    const rana = (await signIn(RANA)).agent;
    const customer = await rana
      .post("/api/factory/customers")
      .send({ legalName: `${PREFIX} Rana's customer`, active: true });
    expect(customer.status, JSON.stringify(customer.body)).toBeLessThan(300);
    const localId = Number(customer.body.id);

    // The owner, working on the same PC, sees it straight away.
    const owner = await signIn({ username: `${PREFIX}_testuser`, password: "testpassword123" });
    const seen = await owner.agent.get("/api/factory/customers");
    expect(JSON.stringify(seen.body)).toContain(`${PREFIX} Rana's customer`);
    const order = await owner.agent
      .post("/api/factory/customer-orders")
      .send({ customerId: localId, orderDate: "2026-08-01" });
    expect(order.status, JSON.stringify(order.body)).toBe(200);

    const ownerInCloud = await cloudClient({ username: `${PREFIX}_testuser`, password: "testpassword123" });
    // Rana's session ran out: her entry waits, and the order that needs it waits too.
    const early = await deliverOutbox(h.copy.local, ownerInCloud);
    expect(early).toMatchObject({ applied: 0, refused: 0 });

    const report = await deliverOutbox(h.copy.local, ownerInCloud, {
      people: new Map([[ranaId, await cloudClient(RANA)]]),
    });
    const answers = await h.copy.local.query("SELECT user_id, status, code, detail FROM pc_local.outbox ORDER BY id");
    expect(report, JSON.stringify(answers.rows)).toMatchObject({ applied: 2, refused: 0, conflicts: 0 });
    const filed = await pool.query(
      `SELECT o.customer_id, c.legal_name FROM customer_orders o JOIN customers c ON c.id = o.customer_id
        WHERE o.company_id = $1`,
      [h.ctx.companyId]
    );
    expect(filed.rows[0].legal_name).toBe(`${PREFIX} Rana's customer`);
    const makers = await h.copy.local.query("SELECT user_id FROM pc_local.outbox ORDER BY id");
    expect(makers.rows.map((row) => row.user_id)).toEqual([ranaId, h.ctx.userId]);
    await h.clearOutbox();
  });

  it("stops a password the cloud no longer accepts", async () => {
    online = true;
    await pool.query("UPDATE users SET password = $2 WHERE id = $1", [ranaId, await bcrypt.hash("changed-1", 4)]);
    await pool.query("DELETE FROM session WHERE sess->>'userId' = $1", [ranaId]).catch(() => undefined);
    await h.copy.local.query("UPDATE pc_local.cloud_sessions SET expired = true WHERE user_id = $1", [ranaId]);
    expect((await signIn(RANA)).status).toBe(401);
    online = false;
    expect((await signIn(RANA)).status).toBe(401);
    online = true;
    expect((await signIn({ ...RANA, password: "changed-1" })).status).toBe(200);
  });
});
