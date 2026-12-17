import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtemp, readFile, readdir, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import puppeteer from "puppeteer";

import {
  createPhonePreviewServer,
  hashAccessPassword,
} from "../deploy/offline-browser-pilot/phonePreviewServer.mjs";

const publicRoot = resolve("dist/offline-phone-preview-public");
const chrome = process.env.CHROME_BIN || (await puppeteer.executablePath());
const profile = await mkdtemp(join(tmpdir(), "erp-offline-phone-preview-profile-"));
const tlsDirectory = await mkdtemp(join(tmpdir(), "erp-offline-phone-preview-tls-"));
const accessPassword = "local-dummy-phone-preview-password";
const cookieSecret = "local-dummy-phone-preview-cookie-secret-2026";
const passphrases = new Map([[7, "synthetic-alpha-offline"], [8, "synthetic-beta-offline"]]);
const preparationTrace = [];

function generateTlsCertificate() {
  const keyPath = join(tlsDirectory, "key.pem");
  const certPath = join(tlsDirectory, "cert.pem");
  execFileSync("openssl", [
    "req", "-x509", "-newkey", "rsa:2048", "-nodes",
    "-keyout", keyPath, "-out", certPath,
    "-subj", "/CN=localhost", "-days", "1",
    "-addext", "subjectAltName=DNS:localhost,IP:127.0.0.1",
  ], { stdio: "ignore" });
  return Promise.all([readFile(keyPath), readFile(certPath)]).then(([key, cert]) => ({ key, cert }));
}

async function listen(server) {
  await new Promise((resolveListen, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", () => {
      server.off("error", reject);
      resolveListen();
    });
  });
  const address = server.address();
  if (!address || typeof address === "string") throw new Error("OFFLINE_PHONE_PREVIEW_SERVER_UNAVAILABLE");
  return `https://localhost:${address.port}`;
}

async function closeServer(server) {
  if (!server.listening) return;
  await new Promise((resolveClose) => server.close(resolveClose));
}

async function launch(mobile = false) {
  return puppeteer.launch({
    headless: true,
    executablePath: chrome,
    userDataDir: profile,
    defaultViewport: mobile
      ? { width: 390, height: 844, deviceScaleFactor: 3, isMobile: true, hasTouch: true }
      : { width: 1280, height: 900 },
    args: ["--no-sandbox", "--disable-setuid-sandbox", "--ignore-certificate-errors"],
  });
}

async function passPreviewGate(page, origin) {
  await page.goto(`${origin}/inventory`, { waitUntil: "domcontentloaded" });
  assert.equal(new URL(page.url()).pathname, "/pilot-access");
  await page.type('input[name="password"]', "wrong-local-password");
  await Promise.all([page.waitForNavigation({ waitUntil: "domcontentloaded" }), page.click('button[type="submit"]')]);
  assert.equal((await page.$eval("h1", (node) => node.textContent)), "Private synthetic preview");
  await page.$eval('input[name="password"]', (input) => { input.value = ""; });
  await page.type('input[name="password"]', accessPassword);
  await Promise.all([page.waitForNavigation({ waitUntil: "domcontentloaded" }), page.click('button[type="submit"]')]);
  assert.equal(new URL(page.url()).pathname, "/inventory");
  const cookies = await page.cookies();
  const gate = cookies.find((cookie) => cookie.name === "__Host-offline_phone_preview");
  assert.ok(gate?.httpOnly && gate.secure && gate.sameSite === "Strict", "OFFLINE_PHONE_PREVIEW_SECURE_COOKIE_MISSING");
}

async function waitForOnlineApp(page) {
  assert.equal(await page.evaluate(() => document.documentElement.dataset.offlinePageReads), "enabled", "OFFLINE_PHONE_PREVIEW_BUILD_FLAG_MISSING");
  await page.waitForSelector('[data-testid="button-company-selector"]', { timeout: 20_000 });
  await page.waitForFunction(async () => Boolean((await navigator.serviceWorker?.ready)?.active));
  if (!(await page.evaluate(() => Boolean(navigator.serviceWorker.controller)))) await page.reload({ waitUntil: "networkidle0" });
}

async function saveInventoryScope(page) {
  await page.waitForSelector('[data-testid="offline-read-preparation"], [data-testid="offline-banner"]', { timeout: 15_000 });
  await page.click('[data-testid="offline-read-preparation"], [data-testid="offline-banner"]');
  await page.waitForSelector("#offline-vault-passphrase", { timeout: 15_000 });
  await page.evaluate(() => {
    const inventory = [...document.querySelectorAll("label")]
      .find((label) => label.textContent?.includes("Save complete Inventory pages"))
      ?.querySelector('input[type="checkbox"]');
    if (!(inventory instanceof HTMLInputElement)) throw new Error("OFFLINE_PHONE_PREVIEW_INVENTORY_SCOPE_MISSING");
    if (!inventory.checked) inventory.click();
    const netPositionDate = [...document.querySelectorAll("label")]
      .find((label) => label.textContent?.includes("Net Position as-of date"))
      ?.querySelector("input");
    if (!(netPositionDate instanceof HTMLInputElement)) throw new Error("OFFLINE_PHONE_PREVIEW_NET_POSITION_SCOPE_MISSING");
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")?.set?.call(netPositionDate, "2026-12-11");
    netPositionDate.dispatchEvent(new Event("input", { bubbles: true }));
    netPositionDate.dispatchEvent(new Event("change", { bubbles: true }));
    const save = [...document.querySelectorAll("button")].find((button) => button.textContent?.trim() === "Save preparation scope");
    if (!(save instanceof window.HTMLButtonElement)) throw new Error("OFFLINE_PHONE_PREVIEW_SCOPE_SAVE_MISSING");
    save.click();
  });
  await page.waitForFunction(() => document.body.innerText.includes("Exact preparation scope saved."));
}

async function prepareCompany(page, companyId) {
  await saveInventoryScope(page);
  await page.type("#offline-vault-passphrase", passphrases.get(companyId));
  await page.click('[data-testid="button-prepare-offline"]');
  await page.waitForFunction(() => {
    const button = document.querySelector('[data-testid="button-prepare-offline"]');
    return button instanceof window.HTMLButtonElement && !button.disabled && !button.textContent?.includes("Preparing");
  }, { timeout: 30_000 });
  const text = await page.evaluate(() => document.body.innerText);
  assert.doesNotMatch(text, /Preparation failed|capture invalid|not published/i, `OFFLINE_PHONE_PREVIEW_PREP_FAILED:${JSON.stringify(preparationTrace.slice(-20))}:${text.slice(-1200)}`);
  await page.click('[aria-label="Close panel"]');
  await page.waitForSelector("#offline-vault-passphrase", { hidden: true, timeout: 10_000 });
}

async function switchOnlineCompany(page, companyId) {
  const selectors = await page.$$('[data-testid="button-company-selector"]');
  for (const selector of selectors) {
    const box = await selector.boundingBox();
    if (box?.width && box?.height) {
      await selector.focus();
      await page.keyboard.press("Enter");
      break;
    }
  }
  await page.waitForSelector(`[data-testid="company-option-${companyId}"]`, { timeout: 10_000 });
  await page.click(`[data-testid="company-option-${companyId}"]`);
  await page.waitForFunction((id) => localStorage.getItem("selectedCompanyId") === String(id), {}, companyId);
}

async function prepareShell(page) {
  const assets = (await readdir(join(publicRoot, "assets")))
    .filter((name) => /^(?:OfflineSavedWorkspace|offlineReadCache)-.*\.js$/.test(name))
    .map((name) => `/assets/${name}`);
  await page.evaluate(async (offlineAssets) => {
    for (const asset of offlineAssets) {
      const response = await fetch(asset);
      if (!response.ok) throw new Error(`OFFLINE_PHONE_PREVIEW_ASSET_FAILED:${asset}`);
    }
    const entry = [...document.querySelectorAll('script[type="module"][src]')]
      .map((script) => new URL(script.src).pathname)
      .find((path) => /^\/assets\/.*\.js$/.test(path));
    const resources = performance.getEntriesByType("resource").map((item) => item.name).filter((name) => /\/assets\/.*\.(?:js|css)$/.test(name));
    const preloads = [...document.querySelectorAll('link[rel="modulepreload"],link[rel="stylesheet"]')].map((link) => new URL(link.href).pathname);
    const list = [...new Set([...offlineAssets, ...preloads, ...resources.slice().reverse().map((name) => new URL(name).pathname)])].slice(0, 139);
    if (!entry || !navigator.serviceWorker.controller) throw new Error("OFFLINE_PHONE_PREVIEW_SHELL_PREREQUISITES_MISSING");
    await new Promise((resolveReady, reject) => {
      const channel = new window.MessageChannel();
      const timeout = setTimeout(() => reject(new Error("OFFLINE_PHONE_PREVIEW_SHELL_TIMEOUT")), 30_000);
      channel.port1.onmessage = (event) => {
        clearTimeout(timeout);
        event.data?.ready ? resolveReady() : reject(new Error(`OFFLINE_PHONE_PREVIEW_SHELL_REFUSED:${JSON.stringify(event.data)}`));
      };
      navigator.serviceWorker.controller.postMessage({ type: "PREPARE_OFFLINE_SHELL", entry, assets: list }, [channel.port2]);
    });
  }, assets);
}

async function setOffline(page) {
  const cdp = await page.createCDPSession();
  await cdp.send("Network.enable");
  await cdp.send("Network.emulateNetworkConditions", { offline: true, latency: 0, downloadThroughput: 0, uploadThroughput: 0 });
}

async function selectTicket(page, companyId) {
  await page.waitForSelector("select", { timeout: 30_000 });
  const value = await page.$eval("select", (select, id) => [...select.options].find((item) => item.textContent?.startsWith(`Company ${id} ·`))?.value || "", companyId);
  assert.ok(value, `OFFLINE_PHONE_PREVIEW_TICKET_MISSING:${companyId}`);
  await page.select("select", value);
}

async function unlock(page, companyId) {
  await selectTicket(page, companyId);
  await page.type('input[type="password"]', passphrases.get(companyId));
  await page.click('button[type="submit"]');
}

async function assertCompany(page, companyId) {
  await unlock(page, companyId);
  const prefix = companyId === 7 ? "ALPHA" : "BETA";
  const other = companyId === 7 ? "BETA" : "ALPHA";
  await page.waitForFunction((sentinel) => document.body.innerText.includes(sentinel), { timeout: 20_000 }, `${prefix}-G1-PAGE-2`);
  const text = await page.evaluate(() => document.body.innerText);
  assert.match(text, new RegExp(`${prefix}-G1-PAGE-2`));
  assert.doesNotMatch(text, new RegExp(`${other}-G`));
  assert.match(text, /Offline saved workspace — read only\. No transactions can be posted here\./);
}

let server;
let browser;
try {
  const tls = await generateTlsCertificate();
  const accessHash = await hashAccessPassword(accessPassword, Buffer.alloc(16, 11));
  server = createPhonePreviewServer({ manualPreparation: true, publicRoot, accessHash, cookieSecret, tls, sessionTtlMs: 15 * 60_000 });
  const origin = await listen(server);
  browser = await launch();
  let page = await browser.newPage();
  page.on("response", (response) => {
    if (response.url().includes("/api/offline-reports/")) preparationTrace.push({ status: response.status(), url: response.url() });
  });
  page.on("requestfailed", (request) => {
    if (request.url().includes("/api/offline-reports/")) preparationTrace.push({ failure: request.failure()?.errorText || "unknown", url: request.url() });
  });
  await passPreviewGate(page, origin);
  await waitForOnlineApp(page);
  await prepareCompany(page, 7);
  await switchOnlineCompany(page, 8);
  await prepareCompany(page, 8);
  const onlineMarker = await page.evaluate(async () => {
    const response = await fetch("/api/phone-preview/version", { credentials: "include", cache: "no-store" });
    if (!response.ok) throw new Error(`OFFLINE_PHONE_PREVIEW_VERSION_${response.status}`);
    return response.json();
  });
  assert.deepEqual(onlineMarker, {
    version: "offline-phone-preview-v1",
    syntheticOnly: true,
    preparedSentinels: [
      { companyId: 7, sentinel: "ALPHA-G1-PAGE-2" },
      { companyId: 8, sentinel: "BETA-G1-PAGE-2" },
    ],
  });
  await prepareShell(page);
  const ticketCount = await page.evaluate(() => new Promise((resolveCount, reject) => {
    const open = window.indexedDB.open("ERPDatabase");
    open.onerror = () => reject(open.error);
    open.onsuccess = () => {
      const request = open.result.transaction("offlineColdStartTickets", "readonly").objectStore("offlineColdStartTickets").count();
      request.onerror = () => reject(request.error);
      request.onsuccess = () => resolveCount(request.result);
    };
  }));
  assert.equal(ticketCount, 2);
  await browser.close();
  browser = null;
  await closeServer(server);

  browser = await launch(true);
  page = await browser.newPage();
  await page.setUserAgent("Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 Mobile/15E148 Phase3Emulation");
  await setOffline(page);
  await page.goto(`${origin}/inventory?page=2&pageSize=100`, { waitUntil: "domcontentloaded" });
  await page.waitForFunction(() => document.body.innerText.includes("Open a prepared company"), { timeout: 30_000 });
  await assertCompany(page, 7);
  await page.evaluate(() => {
    const button = [...document.querySelectorAll("button")].find((item) => item.textContent?.includes("Lock / switch company"));
    if (!(button instanceof window.HTMLButtonElement)) throw new Error("OFFLINE_PHONE_PREVIEW_SWITCH_MISSING");
    button.click();
  });
  await page.waitForFunction(() => document.body.innerText.includes("Open a prepared company"));
  await assertCompany(page, 8);
  const writes = [];
  page.on("request", (request) => { if (!["GET", "HEAD", "OPTIONS"].includes(request.method())) writes.push(`${request.method()} ${request.url()}`); });
  await page.goto(`${origin}/vouchers/new`, { waitUntil: "domcontentloaded" });
  await page.waitForFunction(() => document.body.innerText.includes("Open a prepared company"));
  await unlock(page, 8);
  await page.waitForFunction(() => document.body.innerText.includes("Offline saved workspace — read only") && !document.body.innerText.includes("Open a prepared company"));
  assert.deepEqual(writes, []);
  console.log(JSON.stringify({
    result: "passed",
    gate: "wrong password denied; secure short-lived cookie accepted",
    preparedCompanies: [7, 8],
    onlineVersion: onlineMarker.version,
    onlineSentinels: onlineMarker.preparedSentinels,
    cleanStorageContext: "new temporary Chromium profile",
    mobile: "Chromium 390x844 touch/iPhone user-agent emulation; not physical Safari",
    outage: "server closed plus CDP network offline after full browser relaunch",
    companyIsolation: true,
    writesAttemptedOffline: writes.length,
  }));
} finally {
  if (browser) await browser.close().catch((error) => console.warn("Browser fixture cleanup failed", error));
  if (server) await closeServer(server).catch((error) => console.warn("Browser fixture cleanup failed", error));
  await rm(profile, { recursive: true, force: true });
  await rm(tlsDirectory, { recursive: true, force: true });
}
