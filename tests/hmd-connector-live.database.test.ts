/**
 * The live connector end to end, over HTTP and through the ERP's own sign-in,
 * while PostgreSQL enforces row security: the application connects as a member
 * of erp_app, like the live site, and never as the owner of the tables.
 */
import { createHash, randomBytes } from "node:crypto";
import { createServer, type Server } from "node:http";
import express from "express";
import { Client } from "pg";
import { afterAll, beforeAll, expect, it, vi } from "vitest";
import business from "../server/services/hmdConnector/business-reads.json";
import manifest from "../server/services/hmdConnector/hmd-isolated-erp-reads.json";
import { httpBrowser } from "./helpers/httpBrowser";

const HOST = "erp.invalid";
const ORIGIN = "https://" + HOST;
const CALLBACK = "https://claude.ai/api/mcp/auth_callback";
const PASSWORD = "synthetic-password-1";
const LOGIN = "hmd_live_test_login";
const VIEWS = [...manifest.bindings, ...business].filter((b) => b.action === "view");
const verifier = "v".repeat(43);
const consentPath =
  "/oauth/authorize?" +
  new URLSearchParams({
    client_id: "claude",
    redirect_uri: CALLBACK,
    response_type: "code",
    code_challenge: createHash("sha256").update(verifier).digest("base64url"),
    code_challenge_method: "S256",
    state: "synthetic-state",
    resource: ORIGIN + "/mcp",
    scope: "hmd:access",
  });

let owner: Client, server: Server, sample: number, second: number, foreign: number, saleId: number;
const people: Record<string, string> = {};
const ownerUrl = process.env.DATABASE_URL ?? "";

const first = async <T>(result: Promise<{ rows: T[] }>) => (await result).rows[0];
const addCompany = async (code: string) =>
  (
    await first(
      owner.query(
        "INSERT INTO companies (code, name, company_type) VALUES ($1::varchar, $1::text, 'erp') RETURNING id",
        [code]
      )
    )
  ).id;

async function addPerson(username: string, password: string, roles: [number, string][]) {
  const { id } = await first(
    owner.query("INSERT INTO users (username, password) VALUES ($1, $2) RETURNING id", [username, password])
  );
  for (const [companyId, role] of roles)
    await owner.query("INSERT INTO user_company_roles (user_id, company_id, role) VALUES ($1, $2, $3)", [
      id,
      companyId,
      role,
    ]);
  people[username] = id;
}

/** Sample records and people, written by the owner of the tables. */
async function seed() {
  const { addSampleCompany } = await import("../scripts/connector-staging/sampleRecords");
  const { hashPassword } = await import("../server/routes/helpers/passwordHelpers");
  await addSampleCompany();
  sample = (await first(owner.query("SELECT id FROM companies"))).id;
  saleId = (await first(owner.query("SELECT id FROM vouchers WHERE voucher_number = 'SAMPLE-SALE-1'"))).id;
  second = await addCompany("SECOND");
  foreign = await addCompany("FOREIGN");
  const password = await hashPassword(PASSWORD);
  await addPerson("boss", password, [
    [sample, "Admin"],
    [second, "Admin"],
  ]);
  await addPerson("partner", password, [
    [sample, "Admin"],
    [second, "Admin"],
  ]);
  await addPerson("staff", password, [
    [sample, "Manager"],
    [second, "Manager"],
  ]);
  // The pages ticked for them. Everything else in the ERP menu stays closed.
  for (const companyId of [sample, second])
    await owner.query("INSERT INTO erp_user_page_access (company_id, user_id, page_key) VALUES ($1, $2, $3)", [
      companyId,
      people.staff,
      "stock_items",
    ]);
  await addPerson("group", password, [
    [sample, "Admin"],
    [second, "Admin"],
    [foreign, "Admin"],
  ]);
  await addPerson("elsewhere", password, [
    [sample, "Manager"],
    [foreign, "Manager"],
  ]);
  await (await import("../server/db")).pool.end();
}

async function startAsRestrictedLogin() {
  await owner.query(`DROP ROLE IF EXISTS ${LOGIN}`);
  await owner.query(`CREATE ROLE ${LOGIN} LOGIN PASSWORD 'synthetic' IN ROLE erp_app`);
  const url = new URL(ownerUrl);
  url.username = LOGIN;
  url.password = "synthetic";
  vi.resetModules();
  vi.stubEnv("DATABASE_URL", url.href);
  vi.stubEnv("HMD_CONNECTOR_PUBLIC_URL", ORIGIN);
  const { createHttpApp } = await import("../server/httpApp");
  const { buildSessionMiddleware } = await import("../server/startup/sessionMiddleware");
  const { mountAiConnector } = await import("../server/startup/mountAiConnector");
  const { registerCsrfProtection } = await import("../server/security/csrfProtection");
  const { registerRoutes } = await import("../server/routes");
  const app = createHttpApp();
  app.set("trust proxy", 1);
  const session = mountAiConnector(app, buildSessionMiddleware());
  app.use(express.json(), session);
  registerCsrfProtection(app);
  await registerRoutes(app);
  server = createServer(app).listen(0, "127.0.0.1");
  await new Promise((resolve) => server.once("listening", resolve));
}

beforeAll(async () => {
  owner = new Client({ connectionString: ownerUrl });
  await owner.connect();
  await seed();
  await startAsRestrictedLogin();
}, 120_000);
afterAll(async () => {
  await new Promise((resolve) => server.close(resolve));
  const { pool } = await import("../server/db");
  await pool.end();
  await owner.end();
});

const browser = () => httpBrowser(server, HOST);
type Send = ReturnType<typeof browser>;
const post = (send: Send, path: string, body: object, headers: Record<string, string> = {}) =>
  send(path, {
    method: "POST",
    headers: { "content-type": "application/json", origin: ORIGIN, ...headers },
    body: JSON.stringify(body),
  });

/** Signs in through the ERP and returns a sender for its changes. */
async function signIn(username: string) {
  const send = browser();
  expect((await post(send, "/api/auth/login", { username, password: PASSWORD })).status).toBe(200);
  const { csrfToken } = JSON.parse((await send("/api/csrf-token")).body);
  const change = (path: string, body: object, headers: Record<string, string> = {}) =>
    post(send, "/api/admin/ai-connector/" + path, body, { "x-csrf-token": csrfToken, ...headers });
  return {
    send,
    change,
    allow: (name: string, enabled = true) => change("access", { employeeId: people[name], enabled }),
  };
}

const form = (send: Send, path: string, fields: Record<string, string>, origin?: string) =>
  send(path, {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded", ...(origin ? { origin } : {}) },
    body: new URLSearchParams(fields).toString(),
  });
const hidden = (body: string, name: string) => body.match(new RegExp(`name="${name}" value="([^"]+)"`))?.[1] ?? "";

async function connect(send: Send) {
  const page = await send(consentPath);
  expect(page.status, page.body).toBe(200);
  const consent = { consent_id: hidden(page.body, "consent_id"), csrf: hidden(page.body, "csrf"), decision: "approve" };
  expect((await form(send, "/oauth/authorize", consent, "https://attacker.invalid")).status).not.toBe(303);
  const fresh = (await send(consentPath)).body;
  const approved = await form(
    send,
    "/oauth/authorize",
    { consent_id: hidden(fresh, "consent_id"), csrf: hidden(fresh, "csrf"), decision: "approve" },
    ORIGIN
  );
  expect(approved.status, approved.body).toBe(303);
  const issued = await form(browser(), "/oauth/token", {
    grant_type: "authorization_code",
    client_id: "claude",
    redirect_uri: CALLBACK,
    code: new URL(approved.location).searchParams.get("code") ?? "",
    code_verifier: verifier,
    resource: ORIGIN + "/mcp",
  });
  expect(issued.status, issued.body).toBe(200);
  return JSON.parse(issued.body).access_token as string;
}

const rpc = (token: string, method: string, params: object = {}) =>
  post(
    browser(),
    "/mcp",
    { jsonrpc: "2.0", id: 1, method, params },
    {
      authorization: "Bearer " + token,
      accept: "application/json, text/event-stream",
      "mcp-protocol-version": "2025-06-18",
    }
  );
const call = async (token: string, name: string, args: object = {}) =>
  JSON.parse((await rpc(token, "tools/call", { name, arguments: args })).body).result;
const page = (companyId: number, filters: object = {}) => ({ companyId, input: { limit: 10, offset: 0, filters } });
const status = async (token: string) => (await rpc(token, "ping")).status;

it("runs as the restricted login", async () => {
  const { pool } = await import("../server/db");
  const { rows } = await pool.query("SELECT current_user AS login, row_security_active('vouchers') AS secured");
  expect(rows).toEqual([{ login: LOGIN, secured: true }]);
});

it("lets only another administrator of all the person's companies open access", async () => {
  const boss = await signIn("boss"),
    staff = await signIn("staff");
  expect((await staff.allow("boss")).status).toBe(403);
  expect((await staff.send("/api/admin/ai-connector")).status).toBe(403);
  const own = await boss.allow("boss");
  expect([own.status, JSON.parse(own.body).code]).toEqual([403, "AI_CONNECTOR_OWN_ACCESS"]);
  const other = await boss.allow("elsewhere");
  expect([other.status, JSON.parse(other.body).code]).toEqual([403, "AI_CONNECTOR_NOT_YOUR_COMPANIES"]);
  const forged = await boss.change(
    "access",
    { employeeId: people.staff, enabled: true },
    { origin: "https://attacker.invalid" }
  );
  expect(forged.status).toBe(403);
  const named = await first(
    owner.query("SELECT count(*)::int AS n FROM hmd_connector_security_records WHERE namespace = 'enrollment'")
  );
  expect(named.n).toBe(0);
});

it("sends a person to the ERP sign-in, then says when their access is not on", async () => {
  const stranger = await browser()(consentPath);
  expect(stranger.status).toBe(303);
  expect(new URL(stranger.location, ORIGIN).searchParams.get("next")).toBe(consentPath);
  const partner = await signIn("partner");
  const refused = await partner.send(consentPath, { headers: { "accept-language": "fr" } });
  expect(refused.status).toBe(403);
  expect(refused.body).toContain('lang="fr"');
});

it("reads every page of a person's own companies and nothing else", async () => {
  const boss = await signIn("boss");
  expect((await boss.allow("partner")).status).toBe(200);
  expect((await boss.allow("staff")).status).toBe(200);
  const overview = JSON.parse((await boss.send("/api/admin/ai-connector")).body);
  expect(overview).toMatchObject({ status: "ready", enabled: true, address: ORIGIN + "/mcp", clientIds: ["claude"] });
  expect(overview.people.find((p: { username: string }) => p.username === "staff").enabled).toBe(true);
  expect(JSON.stringify(overview)).not.toMatch(/password|epoch/i);

  const token = await connect((await signIn("partner")).send);
  const { tools } = JSON.parse((await rpc(token, "tools/list")).body).result;
  expect(tools.map((t: { name: string }) => t.name).sort()).toEqual(
    ["hmd_companies", ...VIEWS.map((b) => b.name)].sort()
  );
  expect(tools.every((t: { annotations: { readOnlyHint: boolean } }) => t.annotations.readOnlyHint)).toBe(true);
  expect(
    (await call(token, "hmd_companies")).structuredContent.data.companies.map((c: { companyId: number }) => c.companyId)
  ).toEqual([sample, second]);

  const parents: Record<string, number | string> = { date: "2026-11-10", voucherId: saleId };
  for (const { name, parent } of manifest.bindings.filter((b) => b.action === "view")) {
    const filters = parent ? { [parent]: parents[parent] ?? 1 } : {};
    const result = await call(token, name, page(sample, filters));
    expect(result.isError, name).toBe(false);
    expect(result.structuredContent.data.rows.length, name).toBeGreaterThan(0);
    const outside = await call(token, name, page(foreign, filters));
    expect(outside.structuredContent, name).toEqual({ status: "error", code: "access_denied" });
  }
  // Pages without sample records still have to run under row security.
  for (const { name, parent } of business.filter((b) => b.action === "view")) {
    const result = await call(token, name, page(sample, parent ? { [parent]: parents[parent] ?? 1 } : {}));
    expect(["access_denied", undefined], name).toContain(result.structuredContent.code);
  }
  // The same person's other company has no records, so nothing of the first may show there.
  const empty = await call(token, "hmd_erp_stock", page(second));
  expect(empty.structuredContent.data.rows).toEqual([]);
}, 90_000);

it("shows a manager only the ERP pages ticked for them", async () => {
  const token = await connect((await signIn("staff")).send);
  const code = async (name: string, filters = {}) =>
    (await call(token, name, page(sample, filters))).structuredContent.code;
  expect(await code("hmd_erp_stock")).toBeUndefined();
  for (const name of ["hmd_erp_vouchers", "hmd_erp_customers", "hmd_erp_accounts", "hmd_erp_rentals_view"])
    expect(await code(name), name).toBe("access_denied");
  expect(await code("hmd_erp_daybook", { date: "2026-11-10" })).toBe("access_denied");
  await owner.query("INSERT INTO erp_user_page_access (company_id, user_id, page_key) VALUES ($1, $2, 'customers')", [
    sample,
    people.staff,
  ]);
  expect(await code("hmd_erp_customers")).toBeUndefined();
});

it("records no made-up credentials and soon stops the address that sends them", async () => {
  const audited = async () =>
    (await first(owner.query("SELECT count(*)::int AS n FROM hmd_connector_security_audit"))).n;
  const token = await connect((await signIn("staff")).send);
  const before = await audited();
  const guess = async () => {
    const authorization = "Bearer " + randomBytes(32).toString("base64url");
    return (await post(browser(), "/mcp", {}, { authorization, "x-forwarded-for": "192.0.2.9" })).status;
  };
  expect(await guess()).toBe(401);
  expect(await audited()).toBe(before);
  const answers = await Promise.all(Array.from({ length: 70 }, guess));
  expect(answers).toContain(429);
  expect(await audited()).toBe(before);
  expect(await status(token)).toBe(200);
});

it("answers many questions at once without using up the ERP's connections", async () => {
  const token = await connect((await signIn("staff")).send);
  const answers = await Promise.all(Array.from({ length: 12 }, () => call(token, "hmd_erp_stock", page(sample))));
  expect(answers.every((answer) => answer.isError === false)).toBe(true);
});

it("ends a connection at once when a role, a person's access or the switch is taken away", async () => {
  const boss = await signIn("boss");
  const token = await connect((await signIn("staff")).send);
  await owner.query("DELETE FROM user_company_roles WHERE user_id = $1 AND company_id = $2", [people.staff, second]);
  expect((await call(token, "hmd_erp_stock", page(second))).structuredContent.code).toBe("access_denied");
  expect((await call(token, "hmd_erp_stock", page(sample))).isError).toBe(false);

  expect((await boss.change("switch", { enabled: false })).status).toBe(200);
  expect(await status(token)).toBe(503);
  expect((await (await signIn("staff")).send(consentPath)).status).toBe(503);
  // One company's administrator may stop it for everyone, but not start it.
  const partly = await boss.change("switch", { enabled: true });
  expect([partly.status, JSON.parse(partly.body).code]).toEqual([403, "AI_CONNECTOR_NOT_EVERY_COMPANY"]);
  expect((await (await signIn("group")).change("switch", { enabled: true })).status).toBe(200);
  expect(await status(token)).toBe(200);

  expect((await boss.allow("staff", false)).status).toBe(200);
  expect(await status(token)).toBe(401);
  const { rows } = await owner.query(
    "SELECT event_payload ->> 'event' AS event FROM hmd_connector_security_audit WHERE event_payload ->> 'event' IN ('connector_switch', 'enrollment_change')"
  );
  expect(rows.filter((row) => row.event === "connector_switch")).toHaveLength(2);
});

it("asks for the password again before opening, never before closing", async () => {
  const boss = await signIn("boss");
  await owner.query(
    "UPDATE session SET sess = (sess::jsonb - 'passwordAuthenticatedAt')::json WHERE sess ->> 'userId' = $1",
    [people.boss]
  );
  const opened = await boss.change("switch", { enabled: true });
  expect([opened.status, JSON.parse(opened.body).code]).toEqual([403, "SESSION_PASSWORD_CONFIRMATION_REQUIRED"]);
  expect((await boss.change("switch", { enabled: false })).status).toBe(200);
  await owner.query("UPDATE hmd_connector_switch SET enabled = true");
});

it("cleans up ended sign-ins only", async () => {
  const { cleanConnectorRecords } = await import("../server/services/hmdConnector/live/connectorCleanup");
  const count = async () =>
    (await first(owner.query("SELECT count(*)::int AS n FROM hmd_connector_security_records"))).n;
  const before = await count();
  expect(await cleanConnectorRecords()).toBe(0);
  expect(await count()).toBe(before);
  await cleanConnectorRecords(Date.now() + 40 * 24 * 60 * 60 * 1000);
  const { rows } = await owner.query("SELECT DISTINCT namespace FROM hmd_connector_security_records");
  expect(rows).toEqual([{ namespace: "enrollment" }]);
});

it("leaves the ERP's other addresses alone and never answers discovery with a page", async () => {
  const send = browser();
  const about = JSON.parse((await send("/.well-known/oauth-authorization-server")).body);
  expect(about).toMatchObject({ issuer: ORIGIN, token_endpoint: ORIGIN + "/oauth/token" });
  expect((await send("/.well-known/openid-configuration")).status).toBe(404);
  expect(
    (await send("/mcp", { method: "POST", headers: { "content-type": "application/json" }, body: "{}" })).status
  ).toBe(401);
  expect((await send("/api/csrf-token")).status).toBe(200);
});
