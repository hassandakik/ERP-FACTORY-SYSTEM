import assert from "node:assert/strict";
import { mkdtemp, readdir, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import puppeteer from "puppeteer";
import { createOfflineFixtureServer } from "./lib/offline-browser-fixture-server.mjs";
import { awaitFinalPreparation, runPreparationUi } from "./lib/offline-browser-prepare-ui.mjs";
import { verifyPreparedOfflineRoutes } from "./lib/offline-browser-prepared-checks.mjs";
import { verifyOfflineRoutes } from "./lib/offline-browser-route-checks.mjs";
import { buildOfflineRouteSeed } from "./lib/offline-browser-seed.mjs";

const publicRoot = resolve("dist/public");
const workspaceFile = (await readdir(join(publicRoot, "assets"))).find((name) => /^OfflineSavedWorkspace-.*\.js$/.test(name));
if (!workspaceFile) throw new Error("OFFLINE_NORMAL_ROUTE_WORKSPACE_ASSET_MISSING");
const workspaceAsset = `/assets/${workspaceFile}`;
const offlineCacheFile = (await readdir(join(publicRoot, "assets"))).find((name) => /^offlineReadCache-.*\.js$/.test(name));
if (!offlineCacheFile) throw new Error("OFFLINE_NORMAL_ROUTE_CACHE_ASSET_MISSING");
const offlineCacheAsset = `/assets/${offlineCacheFile}`;
const passphrase = "synthetic-offline-passphrase";
const verifyPrepareUi = process.env.VERIFY_OFFLINE_PREP_UI === "1";
const chrome = process.env.CHROME_BIN || (await puppeteer.executablePath());
const profile = await mkdtemp(join(tmpdir(), "erp-offline-normal-route-"));
const seedJs = await buildOfflineRouteSeed(passphrase, verifyPrepareUi);
const { server, counters } = createOfflineFixtureServer({ publicRoot, seedJs, verifyPrepareUi });
await new Promise((resolveListen) => server.listen(0, "127.0.0.1", resolveListen));
const address = server.address();
if (!address || typeof address === "string") throw new Error("OFFLINE_NORMAL_ROUTE_SERVER_UNAVAILABLE");
const origin = `http://127.0.0.1:${address.port}`;

async function launch() {
  return puppeteer.launch({ headless: true, executablePath: chrome, userDataDir: profile, args: ["--no-sandbox", "--disable-setuid-sandbox"] });
}

let browser;
let serverOpen = true;
try {
  browser = await launch();
  let page = await browser.newPage();
  await page.goto(`${origin}/containers`, { waitUntil: "networkidle0" });
  const offlineReadsBuild = await page.evaluate(() => document.documentElement.dataset.offlinePageReads);
  assert.equal(
    offlineReadsBuild,
    "enabled",
    "OFFLINE_NORMAL_ROUTE_BUILD_FLAG_MISSING: rebuild with VITE_OFFLINE_PAGE_READS_ENABLED=1 npm run build"
  );
  await page.waitForFunction(async () => Boolean((await navigator.serviceWorker?.ready)?.active));
  if (!await page.evaluate(() => Boolean(navigator.serviceWorker.controller))) {
    await page.reload({ waitUntil: "networkidle0" });
  }
  if (verifyPrepareUi) await runPreparationUi(page, passphrase, counters);
  await page.addScriptTag({ url: `${origin}/seed.mjs`, type: "module" });
  await page.waitForFunction(() => typeof window.seedOfflineNormalRoute === "function");
  const seeded = await page.evaluate(() => window.seedOfflineNormalRoute());
  assert.equal(seeded.tickets, 1);
  assert.equal(seeded.mismatchedScopeRejected, true);
  assert.equal(seeded.staleBasisRejected, true);
  assert.equal(seeded.salesDetailBulkRejected, true);
  if (verifyPrepareUi) assert.equal(seeded.snapshots, 52, `OFFLINE_PREP_SNAPSHOT_COUNT:${seeded.snapshots}`);
  else assert.equal(seeded.snapshots, 33);
  if (verifyPrepareUi) await awaitFinalPreparation(page, passphrase, counters);
  await page.evaluate(async (asset) => import(asset), workspaceAsset);
  await page.evaluate(async (asset) => {
    const response = await fetch(asset);
    if (!response.ok) throw new Error("offline cache chunk fetch failed");
  }, offlineCacheAsset);
  await page.evaluate(async (offlineAssets) => {
    const entry = [...document.querySelectorAll('script[type="module"][src]')]
      .map((script) => new URL(script.src).pathname)
      .find((path) => /^\/assets\/.*\.js$/.test(path));
    const resources = performance
      .getEntriesByType("resource")
      .map((item) => item.name)
      .filter((name) => /\/assets\/.*\.(?:js|css)$/.test(name));
    await Promise.all(resources.map((name) => fetch(name)));
    const preloads = [...document.querySelectorAll('link[rel="modulepreload"],link[rel="stylesheet"]')]
      .map((link) => new URL(link.href).pathname);
    const assets = [...new Set([...offlineAssets, ...preloads, ...resources.slice().reverse().map((name) => new URL(name).pathname)])].slice(0, 139);
    if (!entry || !navigator.serviceWorker.controller) throw new Error("offline shell prerequisites missing");
    await new Promise((resolve, reject) => {
      const channel = new MessageChannel();
      const timeout = setTimeout(() => reject(new Error("offline shell timeout")), 30000);
      channel.port1.onmessage = (event) => {
        clearTimeout(timeout);
        event.data?.ready ? resolve() : reject(new Error("offline shell refused"));
      };
      navigator.serviceWorker.controller.postMessage({ type: "PREPARE_OFFLINE_SHELL", entry, assets }, [channel.port2]);
    });
  }, [workspaceAsset, offlineCacheAsset]);
  await browser.close();
  await new Promise((resolveClose) => server.close(resolveClose));
  serverOpen = false;

  browser = await launch();
  page = await browser.newPage();
  const offlineCdp = await page.createCDPSession();
  await offlineCdp.send("Network.enable");
  await offlineCdp.send("Network.emulateNetworkConditions", {
    offline: true,
    latency: 0,
    downloadThroughput: 0,
    uploadThroughput: 0,
  });
  const browserErrors = [];
  page.on("pageerror", (error) => browserErrors.push(String(error)));
  page.on("console", (message) => {
    if (message.type() === "error") browserErrors.push(message.text());
  });
  page.on("requestfailed", (request) => browserErrors.push(`${request.failure()?.errorText}: ${request.url()}`));
  page.on("response", (response) => {
    if (response.status() >= 400) browserErrors.push(`${response.status()}: ${response.url()}`);
  });
  await page.goto(`${origin}/containers`, { waitUntil: "domcontentloaded" });
  try {
    await page.waitForSelector('input[type="password"]', { timeout: 30000 });
  } catch (error) {
    const state = await page.evaluate(async (browserErrors) => ({
      online: navigator.onLine,
      controlled: Boolean(navigator.serviceWorker?.controller),
      databases: await indexedDB.databases(),
      tickets: await new Promise((resolve) => {
        const open = indexedDB.open("ERPDatabase");
        open.onerror = () => resolve("open-error");
        open.onsuccess = () => {
          const db = open.result;
          const tx = db.transaction("offlineColdStartTickets", "readonly");
          const count = tx.objectStore("offlineColdStartTickets").count();
          count.onsuccess = () => resolve(count.result);
          count.onerror = () => resolve("count-error");
        };
      }),
      browserErrors,
      text: document.body.innerText.slice(0, 1000),
    }), browserErrors);
    throw new Error(`Offline workspace did not open: ${JSON.stringify(state)}`, { cause: error });
  }
  await page.type('input[type="password"]', passphrase);
  await page.click('button[type="submit"]');
  await page.waitForSelector('[aria-labelledby="offline-containers-heading"]', { timeout: 15000 });
  const text = await page.evaluate(() => document.body.innerText);
  assert.match(text, /Synthetic Company/);
  if (verifyPrepareUi) await verifyPreparedOfflineRoutes(page, origin, passphrase);
  else await verifyOfflineRoutes(page, origin, passphrase, text, verifyPrepareUi);
} finally {
  await browser?.close();
  if (serverOpen) await new Promise((resolveClose) => server.close(resolveClose));
  await rm(profile, { recursive: true, force: true });
}
