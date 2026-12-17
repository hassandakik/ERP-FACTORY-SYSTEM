import assert from "node:assert/strict";
import { createServer } from "node:http";
import { mkdtemp, readFile, readdir, rm, stat } from "node:fs/promises";
import { tmpdir } from "node:os";
import { extname, join, resolve } from "node:path";
import puppeteer from "puppeteer";

const publicRoot = resolve("dist/public");
const chrome = process.env.CHROME_BIN || (await puppeteer.executablePath());
const profile = await mkdtemp(join(tmpdir(), "erp-offline-phase3-"));
const passphrases = new Map([
  [7, "synthetic-alpha-offline"],
  [8, "synthetic-beta-offline"],
]);
const companies = [
  { companyId: 7, companyCode: "ZM", companyName: "Synthetic Zambia", companyActive: true, companyType: "erp", role: "Developer" },
  { companyId: 8, companyCode: "BETA", companyName: "Synthetic Beta", companyActive: true, companyType: "erp", role: "Developer" },
  { companyId: 9, companyCode: "UNPREP", companyName: "Synthetic Unprepared", companyActive: true, companyType: "erp", role: "Developer" },
];
const types = {
  ".html": "text/html",
  ".js": "text/javascript",
  ".css": "text/css",
  ".json": "application/json",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".jpg": "image/jpeg",
};

let activeCompanyId = 7;
let failNextInventoryFor = null;
const inventoryGenerations = new Map();
const inventoryRequests = new Map();
const onlineNetPositionByCompany = new Map();
const reconstructedRequests = new Map();

const reconstructedPaths = [
  "/api/offline-reports/account-balances",
  "/api/offline-reports/supplier-balances",
  "/api/offline-reports/customer-balances",
  "/api/offline-reports/voucher-history",
  "/api/reports/net-profit-statement",
];

function markReconstructedRequest(companyId, path) {
  const paths = reconstructedRequests.get(companyId) || new Set();
  paths.add(path);
  reconstructedRequests.set(companyId, paths);
}

function reconstructedPayload(companyId, url) {
  const prefix = companyId === 7 ? "ALPHA" : "BETA";
  const capturedAt = "2026-12-14T09:00:00.000Z";
  if (url.pathname === "/api/offline-reports/account-balances") return {
    basisVersion: "offline-account-balances-book-v1", companyId, capturedAt, complete: true,
    asOfDate: "2026-12-14", allPosted: true,
    rows: [{ accountId: companyId * 100 + 1, type: "ledger", code: `${prefix}-ACCOUNT`, name: `${prefix} cash balance`, balance: companyId === 7 ? "701" : "802", balanceSide: "Dr", private: `${prefix}-ACCOUNT-SECRET` }],
  };
  if (url.pathname === "/api/offline-reports/supplier-balances") return {
    basisVersion: "offline-supplier-balances-v1", companyId, capturedAt, complete: true,
    rows: [{ id: companyId * 100 + 2, code: `${prefix}-SUPPLIER`, legalName: `${prefix} supplier balance`, active: true, balance: companyId === 7 ? 71 : 82, balanceSide: "Cr", balanceBasis: "ledger", email: `${prefix}-SUPPLIER-SECRET` }],
  };
  if (url.pathname === "/api/offline-reports/customer-balances") return {
    basisVersion: "offline-customer-balances-v1", companyId, capturedAt, complete: true,
    rows: [{ id: companyId * 100 + 3, code: `${prefix}-CUSTOMER`, legalName: `${prefix} customer balance`, active: true, balance: companyId === 7 ? 73 : 84, balanceSide: "Dr", balanceBasis: "ledger", phone: `${prefix}-CUSTOMER-SECRET` }],
  };
  if (url.pathname === "/api/offline-reports/voucher-history") {
    const startDate = url.searchParams.get("startDate") || "2026-12-14";
    const endDate = url.searchParams.get("endDate") || startDate;
    return {
      basisVersion: "offline-voucher-history-v1", companyId, capturedAt, complete: true,
      scope: { startDate, endDate },
      rows: [{ id: companyId * 100 + 4, voucherNumber: `${prefix}-JV`, voucherType: "Journal", voucherDate: startDate, optional: false, totalAmount: companyId === 7 ? "74" : "85", currency: "USD", locationName: `${prefix} office`, createdAt: capturedAt, description: `${prefix}-VOUCHER-SECRET` }],
    };
  }
  if (url.pathname === "/api/reports/net-profit-statement") {
    const startDate = url.searchParams.get("startDate") || "2026-12-14";
    const endDate = url.searchParams.get("endDate") || startDate;
    const netProfit = companyId === 7 ? 707 : 808;
    return {
      basisVersion: "net-profit-statement-canonical-v1", companyId, currency: "USD", startDate, endDate, capturedAt,
      leftPane: { openingStock: { value: 0 }, purchaseAccounts: { total: 0, count: 0, accounts: [] }, directExpenses: { total: 0, count: 0, accounts: [] }, tradingTotal: netProfit, grossProfit: netProfit, indirectExpenses: { total: 0, count: 0, accounts: [] }, netProfit },
      rightPane: { salesAccounts: { total: netProfit }, directIncomes: { total: 0, count: 0, accounts: [] }, closingStock: { value: 0 }, tradingTotal: netProfit, grossProfitBf: netProfit, indirectIncomes: { total: 0, count: 0, accounts: [] }, total: netProfit },
      privateLedger: `${prefix}-NET-PROFIT-SECRET`,
    };
  }
  return null;
}

function scopedHeaders(companyId = activeCompanyId) {
  const scope = `${companyId}:synthetic-user`;
  return {
    "Content-Type": "application/json",
    "X-ERP-Offline-Core-Scope": scope,
    "X-ERP-Offline-Read-Scope": scope,
  };
}

async function requestBody(request) {
  let body = "";
  for await (const chunk of request) body += chunk;
  return body;
}

function inventoryCapture(companyId, pageSize) {
  const generation = (inventoryGenerations.get(companyId) || 0) + 1;
  inventoryGenerations.set(companyId, generation);
  inventoryRequests.set(companyId, (inventoryRequests.get(companyId) || 0) + 1);
  const revision = `phase3-company-${companyId}-generation-${generation}`;
  const prefix = companyId === 7 ? "ALPHA" : "BETA";
  const locationId = companyId * 10 + 1;
  const rows = Array.from({ length: pageSize + 1 }, (_, index) => ({
    inventoryId: companyId * 100000 + generation * 1000 + index + 1,
    locationId,
    locationName: `${prefix} Warehouse`,
    stockItemId: companyId * 10000 + index + 1,
    stockItemCode: index === pageSize ? `${prefix}-G${generation}-PAGE-2` : `${prefix}-G${generation}-${index + 1}`,
    stockItemName: index === pageSize ? `${prefix} generation ${generation} later page` : `${prefix} generation ${generation} item ${index + 1}`,
    stockItemUom: "EA",
    quantity: String(companyId * 100 + generation * 10 + index + 1),
    stockGroupId: companyId * 100 + 1,
    stockGroupName: `${prefix} group generation ${generation}`,
    categoryName: null,
  }));
  return {
    basisVersion: "offline-inventory-pages-v1",
    companyId,
    capturedAt: new Date().toISOString(),
    revision,
    complete: true,
    filters: { locationId: null, stockGroupId: null, search: null, pageSize },
    total: rows.length,
    pages: [
      { page: 1, pageSize, total: rows.length, totalPages: 2, revision, data: rows.slice(0, pageSize) },
      { page: 2, pageSize, total: rows.length, totalPages: 2, revision, data: rows.slice(pageSize) },
    ],
  };
}

const server = createServer(async (request, response) => {
  const url = new URL(request.url || "/", "http://localhost");
  if (url.pathname === "/api/auth/me") {
    response.writeHead(200, { "Content-Type": "application/json" });
    return response.end(JSON.stringify({ id: "synthetic-user", username: "synthetic", role: "Developer", active: true }));
  }
  if (url.pathname === "/api/auth/session-company") {
    response.writeHead(200, { "Content-Type": "application/json" });
    return response.end(JSON.stringify({ companyId: activeCompanyId, companyRevision: `phase3-${activeCompanyId}` }));
  }
  if (url.pathname === "/api/user/companies") {
    response.writeHead(200, { "Content-Type": "application/json" });
    return response.end(JSON.stringify(companies));
  }
  if (url.pathname === "/api/auth/set-company" && request.method === "POST") {
    let value;
    try {
      value = JSON.parse(await requestBody(request));
    } catch {
      response.writeHead(400, { "Content-Type": "application/json" });
      return response.end(JSON.stringify({ error: "invalid body" }));
    }
    if (![7, 8, 9].includes(value?.companyId)) {
      response.writeHead(403, { "Content-Type": "application/json" });
      return response.end(JSON.stringify({ error: "not assigned" }));
    }
    activeCompanyId = value.companyId;
    response.writeHead(200, { "Content-Type": "application/json" });
    return response.end(JSON.stringify({ companyId: activeCompanyId, companyRevision: `phase3-${activeCompanyId}` }));
  }
  if (url.pathname === "/api/offline-reports/inventory-pages") {
    const companyId = activeCompanyId;
    const pageSize = Number(url.searchParams.get("pageSize") || 100);
    const capture = inventoryCapture(companyId, pageSize);
    if (failNextInventoryFor === companyId) {
      failNextInventoryFor = null;
      capture.complete = false;
    }
    response.writeHead(200, scopedHeaders(companyId));
    return response.end(JSON.stringify(capture));
  }
  if (url.pathname === "/api/offline-reports/net-position-summary") {
    const companyId = activeCompanyId;
    const prefix = companyId === 7 ? "ALPHA" : "BETA";
    const forUsTotal = companyId * 1000 + 100;
    const onUsTotal = 93;
    response.writeHead(200, scopedHeaders(companyId));
    return response.end(JSON.stringify({
      basisVersion: "net-position-canonical-v3-3868",
      companyId,
      currency: "USD",
      asOf: url.searchParams.get("toDate") || "2026-12-11",
      forUsTotal,
      onUsTotal,
      netPosition: forUsTotal - onUsTotal,
      netPositionLabel: `${prefix} canonical 3868`,
      capturedAt: new Date().toISOString(),
    }));
  }
  if (reconstructedPaths.includes(url.pathname)) {
    const companyId = activeCompanyId;
    const payload = reconstructedPayload(companyId, url);
    if (!payload) throw new Error(`OFFLINE_PHASE3_RECONSTRUCTED_PAYLOAD_MISSING:${url.pathname}`);
    markReconstructedRequest(companyId, url.pathname);
    response.writeHead(200, scopedHeaders(companyId));
    return response.end(JSON.stringify(payload));
  }
  if (url.pathname.startsWith("/api/")) {
    if (request.headers["x-erp-offline-core-read"] === "1") await new Promise((resolveDelay) => setTimeout(resolveDelay, 25));
    const object = url.pathname === "/api/company-settings"
      ? {}
      : url.pathname === "/api/my-erp-pages"
        ? { pageKeys: [], fullAccess: true, hiddenErpCostFields: [] }
        : null;
    response.writeHead(200, scopedHeaders());
    return response.end(JSON.stringify(object ?? []));
  }
  let file = resolve(publicRoot, "." + url.pathname);
  try {
    if ((await stat(file)).isDirectory()) file = join(file, "index.html");
  } catch {
    file = join(publicRoot, "index.html");
  }
  try {
    const body = await readFile(file);
    response.writeHead(200, { "Content-Type": types[extname(file)] || "application/octet-stream", "Cache-Control": "no-store" });
    return response.end(body);
  } catch {
    response.writeHead(404);
    return response.end();
  }
});

async function listen(port = 0) {
  await new Promise((resolveListen, reject) => {
    server.once("error", reject);
    server.listen(port, "127.0.0.1", () => {
      server.off("error", reject);
      resolveListen();
    });
  });
  const address = server.address();
  if (!address || typeof address === "string") throw new Error("OFFLINE_PHASE3_SERVER_UNAVAILABLE");
  return address.port;
}

async function closeServer() {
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
    args: ["--no-sandbox", "--disable-setuid-sandbox"],
  });
}

async function waitForOnlineApp(page, origin) {
  await page.goto(`${origin}/inventory`, { waitUntil: "networkidle0" });
  assert.equal(
    await page.evaluate(() => document.documentElement.dataset.offlinePageReads),
    "enabled",
    "OFFLINE_PHASE3_BUILD_FLAG_MISSING"
  );
  await page.waitForSelector('[data-testid="button-company-selector"]', { timeout: 20000 });
  await page.waitForFunction(async () => Boolean((await navigator.serviceWorker?.ready)?.active));
  if (!(await page.evaluate(() => Boolean(navigator.serviceWorker.controller)))) await page.reload({ waitUntil: "networkidle0" });
}

async function openPreparation(page) {
  const selector = '[data-testid="offline-read-preparation"], [data-testid="offline-banner"]';
  await page.waitForSelector(selector, { timeout: 15000 });
  await page.click(selector);
  await page.waitForSelector("#offline-vault-passphrase", { timeout: 15000 });
}

async function saveInventoryScope(page) {
  await page.evaluate(() => {
    const inventory = [...document.querySelectorAll("label")]
      .find((label) => label.textContent?.includes("Save complete Inventory pages"))
      ?.querySelector('input[type="checkbox"]');
    if (!(inventory instanceof HTMLInputElement)) throw new Error("OFFLINE_PHASE3_INVENTORY_SCOPE_MISSING");
    if (!inventory.checked) inventory.click();
    const netPositionDate = [...document.querySelectorAll("label")]
      .find((label) => label.textContent?.includes("Net Position as-of date"))
      ?.querySelector("input");
    if (!(netPositionDate instanceof HTMLInputElement)) throw new Error("OFFLINE_PHASE3_NET_POSITION_SCOPE_MISSING");
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")?.set?.call(netPositionDate, "2026-12-11");
    netPositionDate.dispatchEvent(new Event("input", { bubbles: true }));
    netPositionDate.dispatchEvent(new Event("change", { bubbles: true }));
    const save = [...document.querySelectorAll("button")].find((button) => button.textContent?.trim() === "Save preparation scope");
    if (!(save instanceof window.HTMLButtonElement)) throw new Error("OFFLINE_PHASE3_SCOPE_SAVE_MISSING");
    save.click();
  });
  await page.waitForFunction(() => document.body.innerText.includes("Exact preparation scope saved."));
}

async function prepareCompany(page, companyId, { expectFailure = false } = {}) {
  const onlineNetPosition = await page.evaluate(async () => {
    const response = await fetch("/api/offline-reports/net-position-summary?currency=USD&toDate=2026-12-11", {
      headers: { "X-ERP-Offline-Read": "1" },
    });
    if (!response.ok) throw new Error(`OFFLINE_PHASE3_NET_POSITION_SOURCE_${response.status}`);
    return response.json();
  });
  assert.equal(onlineNetPosition.companyId, companyId, "OFFLINE_PHASE3_NET_POSITION_COMPANY_SCOPE");
  assert.equal(onlineNetPosition.currency, "USD", "OFFLINE_PHASE3_NET_POSITION_CURRENCY_SCOPE");
  assert.equal(onlineNetPosition.asOf, "2026-12-11", "OFFLINE_PHASE3_NET_POSITION_DATE_SCOPE");
  assert.equal(onlineNetPosition.basisVersion, "net-position-canonical-v3-3868", "OFFLINE_PHASE3_NET_POSITION_BASIS");
  onlineNetPositionByCompany.set(companyId, onlineNetPosition);
  await openPreparation(page);
  await saveInventoryScope(page);
  const before = inventoryRequests.get(companyId) || 0;
  await page.type("#offline-vault-passphrase", passphrases.get(companyId));
  await page.click('[data-testid="button-prepare-offline"]');
  const deadline = Date.now() + 30000;
  while ((inventoryRequests.get(companyId) || 0) <= before && Date.now() < deadline)
    await new Promise((resolveDelay) => setTimeout(resolveDelay, 25));
  assert.ok((inventoryRequests.get(companyId) || 0) > before, `OFFLINE_PHASE3_INVENTORY_REQUEST_MISSING:${companyId}`);
  await page.waitForFunction(
    () => {
      const button = document.querySelector('[data-testid="button-prepare-offline"]');
      return button instanceof window.HTMLButtonElement && !button.disabled && !button.textContent?.includes("Preparing");
    },
    { timeout: 30000 }
  );
  const text = await page.evaluate(() => document.body.innerText);
  if (expectFailure) assert.match(text, /Preparation failed|capture invalid/i, `OFFLINE_PHASE3_EXPECTED_FAILURE_MISSING:${text.slice(-1200)}`);
  else assert.doesNotMatch(text, /Preparation failed|capture invalid|not published/i, `OFFLINE_PHASE3_PREP_FAILED:${text.slice(-1200)}`);
  if (!expectFailure) {
    const backgroundDeadline = Date.now() + 30000;
    while ((reconstructedRequests.get(companyId)?.size || 0) < reconstructedPaths.length && Date.now() < backgroundDeadline)
      await new Promise((resolveDelay) => setTimeout(resolveDelay, 50));
    assert.deepEqual(
      [...(reconstructedRequests.get(companyId) || [])].sort(),
      [...reconstructedPaths].sort(),
      `OFFLINE_PHASE3_RECONSTRUCTED_REQUESTS_MISSING:${companyId}`
    );
    await page.waitForFunction(
      () => {
        const section = document.querySelector('[aria-label="Automatic offline data preparation"]');
        const text = section?.textContent || "";
        return !text.includes("Verifying online access") &&
          (text.includes("Reviewed screen downloads refreshed.") ||
            text.includes("Some reads could not be saved") ||
            /Saved \d+ of \d+ reviewed downloads/.test(text));
      },
      { timeout: 30000 }
    );
    const backgroundStatus = await page.$eval(
      '[aria-label="Automatic offline data preparation"]',
      (section) => section.textContent || ""
    );
    // Inventory and Daybook already have revision-bound coherent generations.
    // Their two duplicate ordinary seed reads must be refused rather than
    // replacing one page, while the other 17 reviewed reads are saved.
    assert.match(
      backgroundStatus,
      /Some reads could not be saved; previous valid copies are retained\.17\/19 requested screen responses saved\./,
      `OFFLINE_PHASE3_BACKGROUND_UNEXPECTED_TERMINAL_STATE:${backgroundStatus}`
    );
  }
  await page.click('[aria-label="Close panel"]');
  await page.waitForSelector("#offline-vault-passphrase", { hidden: true, timeout: 10000 });
}

async function switchOnlineCompany(page, companyId) {
  const selectors = await page.$$('[data-testid="button-company-selector"]');
  let clicked = false;
  for (const selector of selectors) {
    const box = await selector.boundingBox();
    if (box && box.width > 0 && box.height > 0) {
      await selector.focus();
      await page.keyboard.press("Enter");
      clicked = true;
      break;
    }
  }
  assert.equal(clicked, true, "OFFLINE_PHASE3_VISIBLE_COMPANY_SELECTOR_MISSING");
  try {
    await page.waitForSelector(`[data-testid="company-option-${companyId}"]`, { timeout: 10000 });
  } catch {
    const state = await page.evaluate(() => ({
      selectors: [...document.querySelectorAll('[data-testid="button-company-selector"]')].map((item) => ({
        text: item.textContent,
        title: item.getAttribute("title"),
        disabled: item instanceof window.HTMLButtonElement ? item.disabled : null,
        visible: item instanceof HTMLElement && item.offsetParent !== null,
      })),
      options: [...document.querySelectorAll('[data-testid^="company-option-"]')].map((item) => item.getAttribute("data-testid")),
      tail: document.body.innerText.slice(-800),
    }));
    throw new Error(`OFFLINE_PHASE3_COMPANY_MENU_MISSING:${JSON.stringify(state)}`);
  }
  await page.click(`[data-testid="company-option-${companyId}"]`);
  await page.waitForFunction((id) => localStorage.getItem("selectedCompanyId") === String(id), {}, companyId);
  const deadline = Date.now() + 10000;
  while (activeCompanyId !== companyId && Date.now() < deadline) await new Promise((resolveDelay) => setTimeout(resolveDelay, 25));
  assert.equal(activeCompanyId, companyId, `OFFLINE_PHASE3_SERVER_SWITCH_FAILED:${companyId}`);
}

async function prepareShell(page, origin) {
  const assets = (await readdir(join(publicRoot, "assets")))
    .filter((name) => /^(?:OfflineSavedWorkspace|offlineReadCache)-.*\.js$/.test(name))
    .map((name) => `/assets/${name}`);
  await page.evaluate(async (offlineAssets) => {
    for (const asset of offlineAssets) {
      const response = await fetch(asset);
      if (!response.ok) throw new Error(`OFFLINE_PHASE3_ASSET_FAILED:${asset}`);
    }
    const entry = [...document.querySelectorAll('script[type="module"][src]')]
      .map((script) => new URL(script.src).pathname)
      .find((path) => /^\/assets\/.*\.js$/.test(path));
    const resources = performance.getEntriesByType("resource")
      .map((item) => item.name)
      .filter((name) => /\/assets\/.*\.(?:js|css)$/.test(name));
    const preloads = [...document.querySelectorAll('link[rel="modulepreload"],link[rel="stylesheet"]')]
      .map((link) => new URL(link.href).pathname);
    const list = [...new Set([...offlineAssets, ...preloads, ...resources.slice().reverse().map((name) => new URL(name).pathname)])].slice(0, 139);
    if (!entry || !navigator.serviceWorker.controller) throw new Error("OFFLINE_PHASE3_SHELL_PREREQUISITES_MISSING");
    await new Promise((resolveReady, reject) => {
      const channel = new window.MessageChannel();
      const timeout = setTimeout(() => reject(new Error("OFFLINE_PHASE3_SHELL_TIMEOUT")), 30000);
      channel.port1.onmessage = (event) => {
        clearTimeout(timeout);
        event.data?.ready ? resolveReady() : reject(new Error(`OFFLINE_PHASE3_SHELL_REFUSED:${JSON.stringify(event.data)}`));
      };
      navigator.serviceWorker.controller.postMessage({ type: "PREPARE_OFFLINE_SHELL", entry, assets: list }, [channel.port2]);
    });
  }, assets, origin);
}

async function setOffline(page) {
  const cdp = await page.createCDPSession();
  await cdp.send("Network.enable");
  await cdp.send("Network.emulateNetworkConditions", {
    offline: true,
    latency: 0,
    downloadThroughput: 0,
    uploadThroughput: 0,
  });
}

async function selectTicket(page, companyId) {
  await page.waitForSelector("select", { timeout: 30000 });
  const value = await page.$eval("select", (select, id) => {
    const option = [...select.options].find((item) => item.textContent?.startsWith(`Company ${id} ·`));
    return option?.value || "";
  }, companyId);
  assert.ok(value, `OFFLINE_PHASE3_TICKET_MISSING:${companyId}`);
  await page.select("select", value);
}

async function unlock(page, companyId, passphrase = passphrases.get(companyId)) {
  await selectTicket(page, companyId);
  await page.click('input[type="password"]', { clickCount: 3 });
  await page.keyboard.press("Backspace");
  await page.type('input[type="password"]', passphrase);
  await page.waitForFunction(() => {
    const submit = document.querySelector('button[type="submit"]');
    return submit instanceof window.HTMLButtonElement && !submit.disabled;
  });
  await page.click('button[type="submit"]');
}

async function openOffline(origin, { mobile = false } = {}) {
  const browser = await launch(mobile);
  const page = await browser.newPage();
  if (mobile) await page.setUserAgent("Mozilla/5.0 (Linux; Android 14; Phase3Emulation) AppleWebKit/537.36 Chrome/143 Mobile Safari/537.36");
  await setOffline(page);
  await page.goto(`${origin}/inventory?page=2&pageSize=100`, { waitUntil: "domcontentloaded" });
  await page.waitForFunction(() => document.body.innerText.includes("Open a prepared company"), { timeout: 30000 });
  return { browser, page };
}

async function assertCompany(page, companyId, generation) {
  await unlock(page, companyId);
  const prefix = companyId === 7 ? "ALPHA" : "BETA";
  const other = companyId === 7 ? "BETA" : "ALPHA";
  try {
    await page.waitForFunction((sentinel) => document.body.innerText.includes(sentinel), { timeout: 20000 }, `${prefix}-G${generation}-PAGE-2`);
  } catch {
    const state = await page.evaluate(() => ({ url: location.href, text: document.body.innerText.slice(-1800) }));
    throw new Error(`OFFLINE_PHASE3_COMPANY_READ_FAILED:${companyId}:G${generation}:${JSON.stringify(state)}`);
  }
  const text = await page.evaluate(() => document.body.innerText);
  assert.match(text, new RegExp(`${prefix}-G${generation}-PAGE-2`));
  assert.doesNotMatch(text, new RegExp(`${other}-G`));
  assert.match(text, /Offline saved workspace — read only\. No transactions can be posted here\./);
  assert.equal(await page.$('[data-testid="button-company-selector"]'), null, "OFFLINE_PHASE3_NORMAL_SELECTOR_MOUNTED");
}

async function assertNetPosition(page, origin, companyId) {
  await page.goto(`${origin}/net-position-details`, { waitUntil: "domcontentloaded" });
  await page.waitForFunction(() => document.body.innerText.includes("Open a prepared company"));
  await unlock(page, companyId);
  const other = companyId === 7 ? "BETA" : "ALPHA";
  const onlineNetPosition = onlineNetPositionByCompany.get(companyId);
  assert.ok(onlineNetPosition, "OFFLINE_PHASE3_ONLINE_NET_POSITION_MISSING");
  await page.waitForFunction(
    (label, value) => document.body.innerText.includes(label) && document.body.innerText.includes(String(value)),
    { timeout: 20000 },
    onlineNetPosition.netPositionLabel,
    onlineNetPosition.netPosition
  );
  const text = await page.evaluate(() => document.body.innerText);
  assert.doesNotMatch(text, new RegExp(`${other} canonical 3868`));
}

async function assertReconstructedRoute(page, origin, companyId, path, selector, expected, forbidden) {
  await page.goto(`${origin}${path}`, { waitUntil: "domcontentloaded" });
  await page.waitForFunction(() => document.body.innerText.includes("Open a prepared company"), { timeout: 30000 });
  await unlock(page, companyId);
  await page.waitForSelector(selector, { timeout: 20000 });
  await page.waitForFunction((value) => document.body.innerText.includes(value), { timeout: 20000 }, expected);
  const text = await page.evaluate(() => document.body.innerText);
  assert.match(text, new RegExp(expected.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")));
  assert.doesNotMatch(text, new RegExp(forbidden.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")));
  assert.doesNotMatch(text, /ACCOUNT-SECRET|SUPPLIER-SECRET|CUSTOMER-SECRET|VOUCHER-SECRET|NET-PROFIT-SECRET/);
}

async function assertReconstructedViews(page, origin, companyId) {
  const prefix = companyId === 7 ? "ALPHA" : "BETA";
  const other = companyId === 7 ? "BETA" : "ALPHA";
  await assertReconstructedRoute(page, origin, companyId, "/accounts", '[aria-labelledby="offline-accounts-heading"]', `${prefix}-ACCOUNT`, `${other}-ACCOUNT`);
  await assertReconstructedRoute(page, origin, companyId, "/parties", '[aria-labelledby="offline-parties-heading"]', `${prefix}-SUPPLIER`, `${other}-SUPPLIER`);
  await assertReconstructedRoute(page, origin, companyId, "/vouchers", '[aria-labelledby="offline-voucher-list-heading"]', `${prefix}-JV`, `${other}-JV`);
  await assertReconstructedRoute(page, origin, companyId, "/analytics", '[aria-labelledby="offline-net-profit-heading"]', companyId === 7 ? "707.00" : "808.00", companyId === 7 ? "808.00" : "707.00");
  await assertReconstructedRoute(page, origin, companyId, "/net-profit-report", '[aria-labelledby="offline-net-profit-heading"]', companyId === 7 ? "707.00" : "808.00", companyId === 7 ? "808.00" : "707.00");
}

let port;
let origin;
let browser;
try {
  port = await listen();
  origin = `http://127.0.0.1:${port}`;
  browser = await launch();
  let page = await browser.newPage();
  await waitForOnlineApp(page, origin);

  await prepareCompany(page, 7);
  await switchOnlineCompany(page, 8);
  await prepareCompany(page, 8);
  await switchOnlineCompany(page, 7);

  failNextInventoryFor = 7;
  await prepareCompany(page, 7, { expectFailure: true });
  assert.equal(inventoryGenerations.get(7), 2, "OFFLINE_PHASE3_FAILED_REFRESH_NOT_ATTEMPTED");
  await prepareShell(page, origin);

  const ticketCount = await page.evaluate(() => new Promise((resolveCount, reject) => {
    const open = window.indexedDB.open("ERPDatabase");
    open.onerror = () => reject(open.error);
    open.onsuccess = () => {
      const request = open.result.transaction("offlineColdStartTickets", "readonly").objectStore("offlineColdStartTickets").count();
      request.onerror = () => reject(request.error);
      request.onsuccess = () => resolveCount(request.result);
    };
  }));
  assert.equal(ticketCount, 2, "OFFLINE_PHASE3_PREPARED_TICKET_COUNT");

  await browser.close();
  browser = null;
  await closeServer();

  let offline = await openOffline(origin);
  browser = offline.browser;
  page = offline.page;
  const ticketText = await page.$eval("select", (select) => [...select.options].map((option) => option.textContent || ""));
  assert.ok(ticketText.some((text) => text.startsWith("Company 7 ·")));
  assert.ok(ticketText.some((text) => text.startsWith("Company 8 ·")));
  assert.ok(ticketText.every((text) => !text.startsWith("Company 9 ·")), "OFFLINE_PHASE3_UNPREPARED_COMPANY_EXPOSED");

  await unlock(page, 7, passphrases.get(8));
  await page.waitForFunction(() => /Saved workspace unavailable or expired\.|Unable to unlock this saved workspace\./.test(document.body.innerText));
  await assertCompany(page, 7, 1);
  await page.evaluate(() => {
    const button = [...document.querySelectorAll("button")].find((item) => item.textContent?.includes("Lock / switch company"));
    if (!(button instanceof window.HTMLButtonElement)) throw new Error("OFFLINE_PHASE3_SWITCH_BUTTON_MISSING");
    button.click();
  });
  await page.waitForFunction(() => document.body.innerText.includes("Open a prepared company"));
  await assertCompany(page, 8, 1);
  await assertNetPosition(page, origin, 7);
  await assertNetPosition(page, origin, 8);
  await assertReconstructedViews(page, origin, 7);
  await assertReconstructedViews(page, origin, 8);

  await page.goto(`${origin}/inventory?page=3&pageSize=100`, { waitUntil: "domcontentloaded" });
  await page.waitForFunction(() => document.body.innerText.includes("Open a prepared company"));
  await unlock(page, 8);
  await page.waitForFunction(() => document.body.innerText.includes("Stock rows weren’t saved as a complete authorized company capture."));
  const writes = [];
  page.on("request", (request) => {
    if (!["GET", "HEAD", "OPTIONS"].includes(request.method())) writes.push(`${request.method()} ${request.url()}`);
  });
  await page.goto(`${origin}/vouchers/new`, { waitUntil: "domcontentloaded" });
  await page.waitForFunction(() => document.body.innerText.includes("Open a prepared company"));
  await unlock(page, 8);
  await page.waitForFunction(() => document.body.innerText.includes("Offline saved workspace — read only") && !document.body.innerText.includes("Open a prepared company"));
  assert.deepEqual(writes, [], `OFFLINE_PHASE3_WRITE_ATTEMPT:${writes.join(",")}`);

  await browser.close();
  browser = null;
  offline = await openOffline(origin, { mobile: true });
  browser = offline.browser;
  page = offline.page;
  const viewport = await page.evaluate(() => ({ width: innerWidth, touch: navigator.maxTouchPoints > 0 }));
  assert.deepEqual(viewport, { width: 390, touch: true });
  await assertCompany(page, 7, 1);
  await page.evaluate(() => {
    const button = [...document.querySelectorAll("button")].find((item) => item.textContent?.includes("Lock / switch company"));
    if (!(button instanceof window.HTMLButtonElement)) throw new Error("OFFLINE_PHASE3_MOBILE_SWITCH_MISSING");
    button.click();
  });
  await page.waitForFunction(() => document.body.innerText.includes("Open a prepared company"));
  await assertCompany(page, 8, 1);
  await browser.close();
  browser = null;

  activeCompanyId = 7;
  await listen(port);
  browser = await launch();
  page = await browser.newPage();
  await waitForOnlineApp(page, origin);
  await prepareCompany(page, 7);
  assert.equal(inventoryGenerations.get(7), 3, "OFFLINE_PHASE3_FRESH_REFRESH_MISSING");
  await prepareShell(page, origin);
  await browser.close();
  browser = null;
  await closeServer();

  offline = await openOffline(origin);
  browser = offline.browser;
  page = offline.page;
  await assertCompany(page, 7, 3);
  assert.doesNotMatch(await page.evaluate(() => document.body.innerText), /ALPHA-G1-PAGE-2/);
  await page.evaluate(() => {
    const button = [...document.querySelectorAll("button")].find((item) => item.textContent?.includes("Lock / switch company"));
    if (!(button instanceof window.HTMLButtonElement)) throw new Error("OFFLINE_PHASE3_FINAL_SWITCH_MISSING");
    button.click();
  });
  await page.waitForFunction(() => document.body.innerText.includes("Open a prepared company"));
  await assertCompany(page, 8, 1);

  await page.evaluate(() => new Promise((resolveUpdate, reject) => {
    const open = window.indexedDB.open("ERPDatabase");
    open.onerror = () => reject(open.error);
    open.onsuccess = () => {
      const tx = open.result.transaction("offlineColdStartTickets", "readwrite");
      const store = tx.objectStore("offlineColdStartTickets");
      const all = store.getAll();
      all.onerror = () => reject(all.error);
      all.onsuccess = () => {
        const ticket = all.result.find((item) => item.companyId === 8);
        if (!ticket) return reject(new Error("OFFLINE_PHASE3_EXPIRY_TICKET_MISSING"));
        ticket.expiresAt = Date.now() - 1;
        store.put(ticket);
      };
      tx.oncomplete = () => resolveUpdate();
      tx.onerror = () => reject(tx.error);
    };
  }));
  await page.reload({ waitUntil: "domcontentloaded" });
  await page.waitForFunction(() => document.body.innerText.includes("Open a prepared company"));
  const afterExpiry = await page.$eval("select", (select) => [...select.options].map((option) => option.textContent || ""));
  assert.ok(afterExpiry.some((text) => text.startsWith("Company 7 ·")));
  assert.ok(afterExpiry.every((text) => !text.startsWith("Company 8 ·")), "OFFLINE_PHASE3_EXPIRED_TICKET_EXPOSED");

  console.log(JSON.stringify({
    result: "passed",
    desktop: "genuine CDP outage after full browser and server restart",
    mobile: "Chromium 390x844 touch emulation; not a physical device",
    preparedCompanies: [7, 8],
    reconstructedNormalRoutes: ["accounts", "parties", "vouchers", "analytics", "net-profit-report"],
    reconstructedPayloadIsolation: "distinct payloads verified for both companies after cold restart",
    unpreparedCompanyRefused: 9,
    failedRefreshPreservedGeneration: 1,
    successfulRefreshPublishedGeneration: 3,
    normalSelectorAvailableOffline: false,
    savedWorkspaceSwitcherAvailableOffline: true,
    writesAttemptedOffline: 0,
  }));
} finally {
  if (browser) await browser.close().catch((error) => console.warn("Browser fixture cleanup failed", error));
  await closeServer().catch((error) => console.warn("Browser fixture cleanup failed", error));
  await rm(profile, { recursive: true, force: true });
}
