import { createHash } from "node:crypto";
import { createServer, request as httpRequest, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { eq } from "drizzle-orm";
import { afterAll, beforeAll, expect, it } from "vitest";
import { companies, users, vouchers } from "@shared/schema";
import { db } from "../server/db";
import { isolatedDatabase } from "../server/services/hmdConnector/isolatedHost";
import { createStagingApp, stagingOperations } from "../server/services/hmdConnector/staging/stagingApp";
import type { StagingConfig } from "../server/services/hmdConnector/staging/stagingConfig";
import { STAGING_STAFF, prepareStagingAccounts } from "../server/services/hmdConnector/staging/stagingAccounts";
import { addSampleCompany } from "../scripts/connector-staging/sampleRecords";
import manifest from "../server/services/hmdConnector/hmd-isolated-erp-reads.json";

const redirect = "https://client.invalid/callback";
const config: StagingConfig = {
  issuer: "https://connector.invalid",
  port: 1,
  clients: [{ type: "public", clientId: "claude", redirectUris: [redirect] }],
  staffPassword: "synthetic-staff-password",
  adminPassword: "synthetic-admin-password",
};
const verifier = "v".repeat(43);
const consentPath =
  "/oauth/authorize?" +
  new URLSearchParams({
    client_id: "claude",
    redirect_uri: redirect,
    response_type: "code",
    code_challenge: createHash("sha256").update(verifier).digest("base64url"),
    code_challenge_method: "S256",
    state: "synthetic-state",
    resource: config.issuer + "/mcp",
    scope: "hmd:access",
  });

let server: Server, companyId: number, staging: ReturnType<typeof createStagingApp>;
beforeAll(async () => {
  isolatedDatabase();
  await expect(prepareStagingAccounts(config)).rejects.toThrow("staging_sample_company");
  await addSampleCompany();
  companyId = await prepareStagingAccounts(config);
  staging = createStagingApp(config, companyId);
  server = createServer(staging.app).listen(0, "127.0.0.1");
  await new Promise((resolve) => server.once("listening", resolve));
});
afterAll(async () => {
  await new Promise((resolve) => server.close(resolve));
  await staging.close();
});

interface Reply {
  status: number;
  location: string;
  body: string;
  referrerPolicy: string;
  contentPolicy: string;
}
/** A browser behind an https proxy: it keeps its cookie, and the proxy repeats its own headers. */
function browser(origin: string | null = config.issuer) {
  let cookie = "";
  return function send(path: string, form?: Record<string, string>, extra: Record<string, string> = {}, raw?: string) {
    const body = raw ?? (form ? new URLSearchParams(form).toString() : undefined);
    const headers = {
      host: "connector.invalid",
      "x-forwarded-proto": "https",
      "x-forwarded-for": ["192.0.2.1", "192.0.2.2"],
      ...(cookie ? { cookie } : {}),
      ...(body === undefined ? {} : { "content-type": "application/x-www-form-urlencoded" }),
      ...(body !== undefined && origin ? { origin } : {}),
      ...extra,
    };
    return new Promise<Reply>((resolve, reject) => {
      const { port } = server.address() as AddressInfo;
      const req = httpRequest({ port, host: "127.0.0.1", path, method: body === undefined ? "GET" : "POST", headers });
      req.on("error", reject).on("response", (res) => {
        const set = res.headers["set-cookie"]?.[0];
        if (set) {
          expect(set).toMatch(/HttpOnly; Secure; SameSite=Lax/);
          cookie = set.split(";")[0];
        }
        let text = "";
        res.setEncoding("utf8").on("data", (chunk) => (text += chunk));
        res.on("end", () =>
          resolve({
            status: res.statusCode ?? 0,
            location: res.headers.location ?? "",
            body: text,
            referrerPolicy: String(res.headers["referrer-policy"]),
            contentPolicy: String(res.headers["content-security-policy"]),
          })
        );
      });
      req.end(body);
    });
  };
}
const field = (page: Reply, name: string) => page.body.match(new RegExp(`name="${name}" value="([^"]+)"`))?.[1] ?? "";
type Send = ReturnType<typeof browser>;

async function signIn(send: Send, username: string, password: string) {
  return send("/staging/sign-in", { username, password });
}

async function connect(staff: Send) {
  const page = await staff(consentPath);
  expect(page.status).toBe(200);
  // A real browser needs both to post consent with its own origin and return to the AI client.
  expect(page.referrerPolicy).toBe("same-origin");
  expect(page.contentPolicy).toContain("form-action 'self' https:;");
  const consent = { consent_id: field(page, "consent_id"), csrf: field(page, "csrf"), decision: "approve" };
  const approved = await staff("/oauth/authorize", consent);
  if (approved.status !== 303) return null;
  const code = new URL(approved.location).searchParams.get("code") ?? "";
  const issued = await browser(null)("/oauth/token", {
    grant_type: "authorization_code",
    client_id: "claude",
    redirect_uri: redirect,
    code,
    code_verifier: verifier,
    resource: config.issuer + "/mcp",
  });
  expect(issued.status).toBe(200);
  return JSON.parse(issued.body).access_token as string;
}

function rpc(token: string, method: string, params: object) {
  const headers = {
    authorization: "Bearer " + token,
    "content-type": "application/json",
    accept: "application/json, text/event-stream",
    "mcp-protocol-version": "2025-06-18",
  };
  return browser(null)("/mcp", undefined, headers, JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }));
}

async function readEveryTool(token: string) {
  const [sale] = await db.select({ id: vouchers.id }).from(vouchers).where(eq(vouchers.voucherNumber, "SAMPLE-SALE-1"));
  const parents: Record<string, number | string> = { date: "2026-11-10", voucherId: sale.id };
  const call = async (name: string, parent: string | null) => {
    const filters = parent ? { [parent]: parents[parent] ?? 1 } : {};
    const reply = await rpc(token, "tools/call", {
      name,
      arguments: { companyId, input: { limit: 10, offset: 0, filters } },
    });
    const result = JSON.parse(reply.body).result;
    expect(result.isError, name).toBe(false);
    expect(result.structuredContent.data.rows.length, name).toBeGreaterThan(0);
  };
  for (const row of manifest.bindings.filter((b) => b.action === "view")) await call(row.name, row.parent);
}

it("offers only plain views and seeds the sample company once", async () => {
  expect(stagingOperations.length).toBe(manifest.bindings.filter((b) => b.action === "view").length);
  expect(await prepareStagingAccounts(config)).toBe(companyId);
  await expect(addSampleCompany()).rejects.toThrow("not empty");
  expect(await db.select({ id: companies.id }).from(companies)).toHaveLength(1);
});

it("connects through sign-in and consent, reads sample data, and stops on request", async () => {
  const admin = browser(),
    staff = browser();
  expect((await signIn(browser("https://attacker.invalid"), "test-staff", config.staffPassword)).status).toBe(403);
  expect((await signIn(staff, "test-staff", config.adminPassword)).status).toBe(401);

  expect((await staff(consentPath)).location).toBe("/staging/sign-in");
  expect((await signIn(staff, "test-staff", config.staffPassword)).location).toBe(consentPath);
  expect(await connect(staff)).toBeNull();

  expect((await signIn(admin, "test-admin", config.adminPassword)).location).toBe("/staging");
  expect((await admin(consentPath)).location).toBe("/staging/sign-in");
  const adminCsrf = field(await admin("/staging"), "csrf"),
    staffCsrf = field(await staff("/staging"), "csrf");
  expect((await admin("/staging/enrollment", { enabled: "true" })).status).toBe(403);
  expect((await staff("/staging/enrollment", { csrf: staffCsrf, enabled: "true" })).status).toBe(403);
  expect((await staff("/staging/stop", { csrf: staffCsrf })).status).toBe(403);
  expect((await admin("/staging/enrollment", { csrf: adminCsrf, enabled: "true" })).body).toContain("Access is on.");

  const token = (await connect(staff)) ?? "";
  const listed = JSON.parse((await rpc(token, "tools/list", {})).body).result;
  expect(listed.nextCursor).toBeUndefined();
  expect(listed.tools).toHaveLength(stagingOperations.length);
  for (const tool of listed.tools)
    expect(tool.annotations).toMatchObject({ readOnlyHint: true, destructiveHint: false });
  await readEveryTool(token);
  const write = await rpc(token, "tools/call", { name: "hmd_journal_post_execute", arguments: {} });
  expect(JSON.parse(write.body).error.code).toBe(-32602);

  await admin("/staging/enrollment", { csrf: adminCsrf, enabled: "false" });
  expect((await rpc(token, "ping", {})).status).toBe(401);
  await admin("/staging/enrollment", { csrf: adminCsrf, enabled: "true" });
  const second = (await connect(staff)) ?? "";
  expect((await rpc(second, "ping", {})).status).toBe(200);
  expect((await admin("/staging/stop", { csrf: adminCsrf })).body).toContain("is stopped");
  expect((await rpc(second, "ping", {})).status).toBe(503);
}, 60000);

it("replaces a changed password and refuses a database that holds another company", async () => {
  const hash = async () =>
    (await db.select({ password: users.password }).from(users).where(eq(users.id, STAGING_STAFF.id)))[0].password;
  const before = await hash();
  await prepareStagingAccounts({ ...config, staffPassword: "synthetic-staff-password-2" });
  expect(await hash()).not.toBe(before);
  await db.insert(companies).values({ name: "Other", code: "OTHER", companyType: "erp" });
  await expect(prepareStagingAccounts(config)).rejects.toThrow("staging_foreign_company");
});
