import assert from "node:assert/strict";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";

import {
  createPhonePreviewServer,
  hashAccessPassword,
  validatePhonePreviewEnvironment,
} from "../deploy/offline-browser-pilot/phonePreviewServer.mjs";

const password = "local-dummy-preview-password";
const cookieSecret = "local-dummy-cookie-secret-that-is-long-enough";

test("deployment configuration refuses database access and every write-capable mode", async () => {
  const accessHash = await hashAccessPassword(password, Buffer.alloc(16, 7));
  const valid = {
    OFFLINE_PILOT_ISOLATED: "1",
    OFFLINE_PILOT_ACCESS_HASH: accessHash,
    OFFLINE_PILOT_COOKIE_SECRET: cookieSecret,
    VITE_OFFLINE_PAGE_READS_ENABLED: "1",
    OFFLINE_BROWSER_PAGE_READS_ENABLED: "1",
    VITE_OFFLINE_POS_CASH_ENABLED: "0",
    OFFLINE_BROWSER_SYNC_ENABLED: "0",
    ENABLE_SCHEDULERS: "false",
  };
  assert.deepEqual(validatePhonePreviewEnvironment(valid), {
    accessHash,
    cookieSecret,
    port: 5000,
    sessionTtlMs: 900_000,
  });
  for (const [name, value] of [
    ["DATABASE_URL", "postgresql://local-dummy/forbidden"],
    ["OFFLINE_BROWSER_SYNC_ENABLED", "1"],
    ["VITE_OFFLINE_POS_CASH_ENABLED", "1"],
    ["VITE_OFFLINE_MODE_ENABLED", "1"],
    ["OFFLINE_BROWSER_POS_CASH_ENABLED", "1"],
    ["ENABLE_SCHEDULERS", "true"],
  ]) {
    assert.throws(() => validatePhonePreviewEnvironment({ ...valid, [name]: value }), /OFFLINE_PHONE_PREVIEW_CONFIG_INVALID/);
  }
  assert.throws(() => validatePhonePreviewEnvironment({ ...valid, OFFLINE_PILOT_ISOLATED: "0" }), /OFFLINE_PHONE_PREVIEW_CONFIG_INVALID/);
});

async function fixture() {
  const publicRoot = await mkdtemp(join(tmpdir(), "offline-phone-preview-"));
  await writeFile(join(publicRoot, "index.html"), "<!doctype html><title>synthetic pilot</title>");
  let clock = Date.parse("2026-12-11T20:00:00.000Z");
  const accessHash = await hashAccessPassword(password, Buffer.alloc(16, 7));
  const server = createPhonePreviewServer({
    publicRoot,
    accessHash,
    cookieSecret,
    now: () => clock,
    sessionTtlMs: 60_000,
  });
  await new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", resolve);
  });
  const address = server.address();
  if (!address || typeof address === "string") throw new Error("preview server did not listen");
  const origin = `http://127.0.0.1:${address.port}`;
  const close = async () => {
    await new Promise((resolve) => server.close(resolve));
    await rm(publicRoot, { recursive: true, force: true });
  };
  return { origin, close, advance: (ms) => { clock += ms; } };
}

async function login(origin, candidate = password) {
  const response = await fetch(`${origin}/pilot-access`, {
    method: "POST",
    redirect: "manual",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ password: candidate }),
  });
  const cookie = response.headers.get("set-cookie")?.split(";", 1)[0] ?? "";
  return { response, cookie };
}

test("the preview gate denies app and API access while leaving only health public", async () => {
  const f = await fixture();
  try {
    const page = await fetch(`${f.origin}/inventory`, { redirect: "manual" });
    assert.equal(page.status, 303);
    assert.equal(page.headers.get("location"), "/pilot-access");
    assert.equal((await fetch(`${f.origin}/api/auth/me`)).status, 401);
    const health = await fetch(`${f.origin}/api/health/ready`);
    assert.equal(health.status, 200);
    assert.deepEqual(await health.json(), { ready: true, synthetic: true, version: "offline-30-screen-preview-v1" });
    assert.equal((await fetch(`${f.origin}/api/phone-preview/version`)).status, 401);
    assert.equal((await fetch(`${f.origin}/inventory?password=${encodeURIComponent(password)}`, { redirect: "manual" })).status, 303);
  } finally {
    await f.close();
  }
});

test("the preview gate issues a short-lived secure cookie without putting credentials in URLs", async () => {
  const f = await fixture();
  try {
    const rejected = await login(f.origin, "wrong-password");
    assert.equal(rejected.response.status, 401);
    assert.equal(rejected.cookie, "");

    const accepted = await login(f.origin);
    assert.equal(accepted.response.status, 303);
    assert.equal(accepted.response.headers.get("location"), "/inventory?tab=by-location");
    const setCookie = accepted.response.headers.get("set-cookie") ?? "";
    assert.match(setCookie, /^__Host-offline_phone_preview=/);
    assert.match(setCookie, /HttpOnly/i);
    assert.match(setCookie, /Secure/i);
    assert.match(setCookie, /SameSite=Strict/i);
    assert.match(setCookie, /Path=\//i);
    assert.doesNotMatch(setCookie, new RegExp(password));

    const me = await fetch(`${f.origin}/api/auth/me`, { headers: { Cookie: accepted.cookie } });
    assert.equal(me.status, 200);
    assert.deepEqual(await me.json(), { id: "synthetic-phone-user", username: "synthetic-phone", role: "Developer", active: true });

    f.advance(60_001);
    assert.equal((await fetch(`${f.origin}/api/auth/me`, { headers: { Cookie: accepted.cookie } })).status, 401);
  } finally {
    await f.close();
  }
});

test("two authenticated sessions keep company selection and captures isolated", async () => {
  const f = await fixture();
  try {
    const first = await login(f.origin);
    const second = await login(f.origin);
    const switched = await fetch(`${f.origin}/api/auth/set-company`, {
      method: "POST",
      headers: { Cookie: first.cookie, "Content-Type": "application/json" },
      body: JSON.stringify({ companyId: 8 }),
    });
    assert.equal(switched.status, 200);

    const firstCompany = await fetch(`${f.origin}/api/auth/session-company`, { headers: { Cookie: first.cookie } });
    const secondCompany = await fetch(`${f.origin}/api/auth/session-company`, { headers: { Cookie: second.cookie } });
    assert.equal((await firstCompany.json()).companyId, 8);
    assert.equal((await secondCompany.json()).companyId, 7);

    const firstCapture = await fetch(`${f.origin}/api/offline-reports/inventory-pages?pageSize=100`, { headers: { Cookie: first.cookie } });
    const secondCapture = await fetch(`${f.origin}/api/offline-reports/inventory-pages?pageSize=100`, { headers: { Cookie: second.cookie } });
    const firstBody = await firstCapture.json();
    const secondBody = await secondCapture.json();
    assert.equal(firstBody.companyId, 8);
    assert.equal(firstBody.pages[1].data[0].stockItemCode, "BETA-G1-PAGE-2");
    assert.equal(secondBody.companyId, 7);
    assert.equal(secondBody.pages[1].data[0].stockItemCode, "ALPHA-G1-PAGE-2");
    const marker = await fetch(`${f.origin}/api/phone-preview/version`, { headers: { Cookie: first.cookie } });
    assert.deepEqual(await marker.json(), {
      version: "offline-30-screen-preview-v1",
      syntheticOnly: true,
      applicationBase: "1a083f88d1acde6dad462d53dd526116e8befc6b",
      businessDate: "2026-12-14",
      locationId: 81,
      stockItemId: 8041,
      accountId: 8012,
      supplierId: 8082,
      companyCodes: ["BETA", "ZM"],
      preparedSentinels: [{ companyId: 8, sentinel: "BETA-G1-PAGE-2" }],
    });
    assert.equal((await fetch(`${f.origin}/api/not-a-preview-contract`, { headers: { Cookie: first.cookie } })).status, 404);
  } finally {
    await f.close();
  }
});

test("the preview server fails closed for business writes and unassigned company switches", async () => {
  const f = await fixture();
  try {
    const accepted = await login(f.origin);
    assert.equal((await fetch(`${f.origin}/api/vouchers`, { method: "POST", headers: { Cookie: accepted.cookie } })).status, 405);
    assert.equal((await fetch(`${f.origin}/api/vouchers/with-entries`, { method: "POST", headers: { Cookie: accepted.cookie } })).status, 405);
    const switchDenied = await fetch(`${f.origin}/api/auth/set-company`, {
      method: "POST",
      headers: { Cookie: accepted.cookie, "Content-Type": "application/json" },
      body: JSON.stringify({ companyId: 9 }),
    });
    assert.equal(switchDenied.status, 403);
  } finally {
    await f.close();
  }
});
