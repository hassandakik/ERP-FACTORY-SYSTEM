import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import puppeteer from "puppeteer";

import { createPhonePreviewServer, hashAccessPassword } from "../deploy/offline-browser-pilot/phonePreviewServer.mjs";

const root = resolve("dist/offline-phone-preview-public");
const profile = await mkdtemp(join(tmpdir(), "erp-offline-30-preview-"));
const tlsDirectory = await mkdtemp(join(tmpdir(), "erp-offline-30-preview-tls-"));
const password = "local-dummy-30-screen-preview-password";
const cookieSecret = "local-dummy-30-screen-preview-cookie-secret";
const chrome = process.env.CHROME_BIN || (await puppeteer.executablePath());

function certificate() {
  const keyPath = join(tlsDirectory, "key.pem");
  const certPath = join(tlsDirectory, "cert.pem");
  execFileSync("openssl", ["req", "-x509", "-newkey", "rsa:2048", "-nodes", "-keyout", keyPath, "-out", certPath, "-subj", "/CN=localhost", "-days", "1", "-addext", "subjectAltName=DNS:localhost,IP:127.0.0.1"], { stdio: "ignore" });
  return Promise.all([readFile(keyPath), readFile(certPath)]).then(([key, cert]) => ({ key, cert }));
}

async function listen(server) {
  await new Promise((resolveListen, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", () => { server.off("error", reject); resolveListen(); });
  });
  const address = server.address();
  if (!address || typeof address === "string") throw new Error("PREVIEW_LISTEN_FAILED");
  return `https://localhost:${address.port}`;
}

async function close(server) {
  if (server.listening) await new Promise((resolveClose) => server.close(resolveClose));
}

async function launch(mobile = false) {
  return puppeteer.launch({
    headless: true,
    executablePath: chrome,
    userDataDir: profile,
    defaultViewport: mobile ? { width: 390, height: 844, deviceScaleFactor: 3, isMobile: true, hasTouch: true } : { width: 1280, height: 900 },
    args: ["--no-sandbox", "--disable-setuid-sandbox", "--ignore-certificate-errors"],
  });
}

async function gate(page, origin) {
  await page.goto(`${origin}/inventory?tab=by-location`, { waitUntil: "domcontentloaded" });
  assert.equal(new URL(page.url()).pathname, "/pilot-access");
  await page.type('input[name="password"]', password);
  await Promise.all([page.waitForNavigation({ waitUntil: "domcontentloaded" }), page.click('button[type="submit"]')]);
  assert.equal(new URL(page.url()).pathname, "/inventory");
  assert.equal(new URL(page.url()).searchParams.get("tab"), "by-location");
}

async function waitForApp(page) {
  await page.waitForSelector('[data-testid="button-company-selector"]', { timeout: 30_000 });
  await page.waitForFunction(async () => Boolean((await navigator.serviceWorker?.ready)?.active), { timeout: 30_000 });
  if (!(await page.evaluate(() => Boolean(navigator.serviceWorker.controller)))) await page.reload({ waitUntil: "networkidle0" });
}

async function waitReady(page, companyId) {
  await page.waitForFunction((id) => {
    const prefix = `erp:synthetic-preview-ready:[${id},`;
    return Object.keys(localStorage).some((key) => key.startsWith(prefix));
  }, { timeout: 60_000 }, companyId);
  const ticket = await page.evaluate(async (id) => new Promise((resolveTicket, reject) => {
    const open = window.indexedDB.open("ERPDatabase");
    open.onerror = () => reject(open.error);
    open.onsuccess = () => {
      const request = open.result.transaction("offlineColdStartTickets", "readonly").objectStore("offlineColdStartTickets").getAll();
      request.onerror = () => reject(request.error);
      request.onsuccess = () => resolveTicket(request.result.find((row) => row.companyId === id) || null);
    };
  }), companyId);
  assert.equal(ticket?.companyId, companyId);
}

async function switchOnline(page, companyId) {
  const button = await page.waitForFunction(() =>
    [...document.querySelectorAll('[data-testid="button-company-selector"]:enabled')]
      .find((item) => item.getClientRects().length && item.getAttribute("aria-expanded") === "false"));
  await button.asElement().click();
  await page.waitForSelector(`[data-testid="company-option-${companyId}"]`);
  await page.click(`[data-testid="company-option-${companyId}"]`);
  await page.waitForFunction((id) => localStorage.getItem("selectedCompanyId") === String(id), {}, companyId);
}

async function offline(page) {
  const cdp = await page.createCDPSession();
  await cdp.send("Network.enable");
  await cdp.send("Network.emulateNetworkConditions", { offline: true, latency: 0, downloadThroughput: 0, uploadThroughput: 0 });
}

async function assertOfflineCompany(page, prefix) {
  await page.waitForFunction((value) => document.body.innerText.includes(value), { timeout: 30_000 }, `${prefix}-G1-PAGE-2`);
  const text = await page.evaluate(() => document.body.innerText);
  assert.match(text, new RegExp(`${prefix}-G1-PAGE-2`));
  assert.doesNotMatch(text, new RegExp(prefix === "ALPHA" ? "BETA-G" : "ALPHA-G"));
  assert.match(text, /Offline saved workspace — read only/);
}

let server;
let browser;
try {
  server = createPhonePreviewServer({
    publicRoot: root,
    accessHash: await hashAccessPassword(password, Buffer.alloc(16, 13)),
    cookieSecret,
    tls: await certificate(),
    sessionTtlMs: 15 * 60_000,
  });
  const origin = await listen(server);
  browser = await launch();
  let page = await browser.newPage();
  await gate(page, origin);
  await waitForApp(page);
  await waitReady(page, 7);
  await switchOnline(page, 8);
  await waitReady(page, 8);
  await switchOnline(page, 7);
  await waitReady(page, 7);
  const marker = await page.evaluate(async () => (await fetch("/api/phone-preview/version", { cache: "no-store" })).json());
  assert.equal(marker.applicationBase, "1a083f88d1acde6dad462d53dd526116e8befc6b");
  assert.deepEqual(marker.preparedSentinels, [{ companyId: 7, sentinel: "ALPHA-G1-PAGE-2" }, { companyId: 8, sentinel: "BETA-G1-PAGE-2" }]);
  await browser.close();
  browser = null;
  await close(server);

  browser = await launch(true);
  page = await browser.newPage();
  await page.setUserAgent("Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 Mobile/15E148 PreviewEmulation");
  const mutations = [];
  page.on("request", (request) => {
    if (!["GET", "HEAD", "OPTIONS"].includes(request.method())) mutations.push(request.method());
  });
  await offline(page);
  await page.goto(`${origin}/inventory?locationId=71&page=2&pageSize=100`, { waitUntil: "domcontentloaded" });
  await assertOfflineCompany(page, "ALPHA");
  const switched = await page.evaluate(() => {
    const button = [...document.querySelectorAll("button")].find((item) => item.textContent?.includes("Switch to Company 8"));
    if (!(button instanceof window.HTMLButtonElement)) return false;
    button.click();
    return true;
  });
  assert.equal(switched, true);
  // The original URL still targets Alpha's location. It must fail closed in Beta.
  await page.waitForFunction(() => document.body.innerText.includes("Synthetic Beta") &&
    document.body.innerText.includes("Stock rows weren’t saved"));
  assert.doesNotMatch(await page.evaluate(() => document.body.innerText), /ALPHA-G|BETA-G/);
  // Request the exact saved Beta page without reloading or changing the selected company.
  await page.evaluate(() => window.history.pushState(null, "", "/inventory?locationId=81&page=2&pageSize=100"));
  await assertOfflineCompany(page, "BETA");
  await page.goBack();
  await page.waitForFunction(() => document.body.innerText.includes("Stock rows weren’t saved"));
  assert.doesNotMatch(await page.evaluate(() => document.body.innerText), /ALPHA-G|BETA-G/);
  await page.goto(`${origin}/pos-customers`, { waitUntil: "domcontentloaded" });
  await page.waitForFunction(() => /unavailable|connection/i.test(document.body.innerText), { timeout: 20_000 });
  assert.deepEqual(mutations, []);
  const resources = await page.evaluate(() => performance.getEntriesByType("resource").filter((entry) => /\/api\//.test(entry.name)).length);
  console.log(JSON.stringify({ result: "passed", applicationBase: marker.applicationBase, automaticPreparation: true, manualPrepareUsed: false, separateOfflinePasswordUsed: false, companies: [7, 8], coldRestart: true, mobile: "Chromium iPhone emulation; not physical iPhone", posCustomers: "online-only", observedApiResourcesAfterOutage: resources, writesAttemptedOffline: mutations.length }));
} finally {
  if (browser) await browser.close().catch((error) => console.warn("Browser fixture cleanup failed", error));
  if (server) await close(server).catch((error) => console.warn("Browser fixture cleanup failed", error));
  await rm(profile, { recursive: true, force: true });
  await rm(tlsDirectory, { recursive: true, force: true });
}
