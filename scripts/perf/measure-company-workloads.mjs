#!/usr/bin/env node
/**
 * System-wide browser performance baseline across company types.
 *
 * Runs against a loopback server built from the checked-out commit, using the
 * disposable fixture from scripts/prepare-system-performance-browser-fixture.mjs
 * (ERP_DUO_CREATE_FIXTURES=1 adds the Retail company). It never accepts a
 * non-loopback base URL.
 *
 * Env: ERP_PERF_BASE_URL (default http://127.0.0.1:5000), ERP_SMOKE_USERNAME,
 * ERP_SMOKE_PASSWORD, ERP_PERF_CHROME_PATH, ERP_PERF_OUTPUT (JSON path),
 * ERP_PERF_PROFILES (comma list of loopback,lebanon,africa),
 * ERP_PERF_REPEATS (default 3), ERP_PERF_IDLE_MS (default 60000; 0 skips).
 *
 * For every company type and network profile it records, with a fresh browser
 * context (empty HTTP cache, no service worker):
 *   - cold authenticated load of the landing page
 *   - warm reload
 *   - client navigation to an unvisited page, then back to the visited page
 * and per profile a company switch A -> B and back. Each sample records:
 *   contentReadyMs  first moment #main-content has text and no visible loading
 *                   indicator for 300 ms (DOM based, identical on any build)
 *   networkQuietMs  last non-persistent request finished (excludes WebSocket,
 *                   SSE and known heartbeats)
 *   request counts by kind, bytes, long-task time and application marks
 *   (window.__HMD_PERF__) when the build provides them.
 * The idle phase counts requests per minute in a visible idle tab.
 */
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { execFileSync } from "node:child_process";
import puppeteer from "puppeteer";

const site = (process.env.ERP_PERF_BASE_URL || "http://127.0.0.1:5000").replace(/\/$/, "");
if (!["127.0.0.1", "localhost", "[::1]"].includes(new URL(site).hostname))
  throw Error("This benchmark requires a loopback server.");
const username = process.env.ERP_SMOKE_USERNAME;
const password = process.env.ERP_SMOKE_PASSWORD;
if (!username || !password) throw Error("ERP_SMOKE_USERNAME and ERP_SMOKE_PASSWORD are required.");

const PROFILES = {
  loopback: { latency: 0, download: -1, upload: -1, cpu: 1 },
  // One-way latency is half the RTT; Chrome applies it per request.
  lebanon: { latency: 100, download: (10 * 1024 * 1024) / 8, upload: (5 * 1024 * 1024) / 8, cpu: 1 },
  africa: { latency: 175, download: (2 * 1024 * 1024) / 8, upload: (1024 * 1024) / 8, cpu: 4 },
};
const profiles = (process.env.ERP_PERF_PROFILES || "loopback,lebanon,africa").split(",").map((s) => s.trim());
for (const p of profiles) assert.ok(PROFILES[p], "unknown profile " + p);
const repeats = Number(process.env.ERP_PERF_REPEATS || 3);
const idleMs = Number(process.env.ERP_PERF_IDLE_MS ?? 60000);

const COMPANIES = [
  { code: "PHASE9-ERP", type: "erp", landing: "/", pages: ["/daybook", "/customers"] },
  { code: "PHASE9-FACTORY", type: "factory", landing: "/", pages: ["/factory/customers", "/factory/accounts"] },
  { code: "PHASE9-RETAIL", type: "retail", landing: "/", pages: ["/inventory", "/retail/stock-count"] },
  { code: "PHASE9-PROPERTIES", type: "properties", landing: "/", pages: ["/properties/accounts", "/properties/daybook"] },
  { code: "PHASE9-SP", type: "supplier_partner", landing: "/", pages: ["/sp/reports", "/sp"] },
];
const SWITCH_PAIRS = [
  ["PHASE9-ERP", "PHASE9-FACTORY"],
  ["PHASE9-FACTORY", "PHASE9-ERP"],
  ["PHASE9-ERP", "PHASE9-PROPERTIES"],
];

const PERSISTENT = [
  /^\/ws/,
  /^\/api\/screen-feed\/control\/status/,
  /^\/api\/screen-feed\/control\/tab-heartbeat/,
  /^\/api\/user-presence/,
  /^\/api\/build-info/,
];
const isPersistent = (u) => PERSISTENT.some((re) => re.test(u.pathname));
const kindOf = (u, type) => {
  if (type === "websocket" || type === "eventsource") return "persistent";
  if (u.pathname.startsWith("/api/")) return "api";
  if (/\.js$/.test(u.pathname)) return "js";
  if (/\.css$/.test(u.pathname)) return "css";
  if (type === "document") return "document";
  return "other";
};
const median = (xs) => {
  const s = xs.filter((x) => Number.isFinite(x)).sort((a, b) => a - b);
  if (!s.length) return null;
  const m = Math.floor(s.length / 2);
  return Number((s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2).toFixed(1));
};
const p90 = (xs) => {
  const s = xs.filter((x) => Number.isFinite(x)).sort((a, b) => a - b);
  return s.length ? Number(s[Math.min(s.length - 1, Math.ceil(0.9 * s.length) - 1)].toFixed(1)) : null;
};

/** Parses the app's Server-Timing header (server/middleware/serverTiming.ts). */
function parseServerTiming(header) {
  const out = {};
  for (const part of String(header).split(",")) {
    const [name, ...params] = part.trim().split(";");
    const dur = params.find((p) => p.trim().startsWith("dur="));
    if (dur) out[name.trim()] = Number(dur.trim().slice(4));
  }
  return out;
}

async function apiLogin() {
  const r = await fetch(site + "/api/auth/login", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ username, password }),
  });
  assert.equal(r.status, 200, "login failed: " + r.status);
  const cookies = r.headers.getSetCookie().map((c) => c.split(";")[0]);
  const cookie = cookies.join("; ");
  const companies = await (await fetch(site + "/api/user/companies", { headers: { cookie } })).json();
  return { cookies, cookie, companies };
}

async function setServerCompany(cookie, companyId) {
  const r = await fetch(site + "/api/auth/set-company", {
    method: "POST",
    headers: { "content-type": "application/json", cookie },
    body: JSON.stringify({ companyId }),
  });
  assert.equal(r.status, 200, "set-company " + r.status);
}

/** Tracks requests on a page through CDP so timings are network-accurate. */
async function instrument(page) {
  const cdp = await page.createCDPSession();
  await cdp.send("Network.enable");
  await cdp.send("Performance.enable");
  const state = { requests: new Map(), log: [] };
  cdp.on("Network.requestWillBeSent", (e) => {
    const u = new URL(e.request.url);
    if (u.origin !== new URL(site).origin) return;
    state.requests.set(e.requestId, {
      path: u.pathname + (u.search.length < 80 ? u.search : ""),
      method: e.request.method,
      kind: kindOf(u, (e.type || "").toLowerCase()),
      persistent: isPersistent(u) || ["EventSource", "WebSocket"].includes(e.type),
      start: e.wallTime * 1000,
      _mono: e.timestamp,
      end: null,
      bytes: 0,
      status: null,
      fromCache: false,
    });
  });
  cdp.on("Network.responseReceived", (e) => {
    const r = state.requests.get(e.requestId);
    if (r) {
      r.status = e.response.status;
      r.fromCache = Boolean(e.response.fromDiskCache || e.response.fromServiceWorker);
      const timing = Object.entries(e.response.headers || {}).find(([k]) => k.toLowerCase() === "server-timing");
      if (timing) r.serverTiming = parseServerTiming(timing[1]);
      if (e.type === "EventSource") r.persistent = true;
    }
  });
  cdp.on("Network.loadingFinished", (e) => {
    const r = state.requests.get(e.requestId);
    if (r) {
      r.end = r.start + (e.timestamp - r._mono) * 1000;
      r.bytes = e.encodedDataLength;
      state.log.push(r);
    }
  });
  cdp.on("Network.loadingFailed", (e) => {
    const r = state.requests.get(e.requestId);
    if (r) {
      r.end = r.start + (e.timestamp - r._mono) * 1000;
      r.failed = true;
      state.log.push(r);
    }
  });
  cdp.on("Network.webSocketCreated", (e) => {
    state.log.push({ path: new URL(e.url).pathname, kind: "persistent", persistent: true, start: null, websocket: true });
  });
  return { cdp, state };
}

async function throttle(cdp, profile) {
  const p = PROFILES[profile];
  await cdp.send("Network.emulateNetworkConditions", {
    offline: false,
    latency: p.latency,
    downloadThroughput: p.download,
    uploadThroughput: p.upload,
  });
  await cdp.send("Emulation.setCPUThrottlingRate", { rate: p.cpu });
}

/** Installed before any app script: DOM readiness probe and long-task total. */
const READINESS_PROBE = `(() => {
  window.__PERF_PROBE__ = { longTaskMs: 0, readyAt: null };
  try {
    new PerformanceObserver((list) => {
      for (const e of list.getEntries()) window.__PERF_PROBE__.longTaskMs += e.duration;
    }).observe({ type: "longtask", buffered: true });
  } catch {}
})();`;

async function waitContentReady(page, sinceEpochMs, timeoutMs = 60000) {
  return page.evaluate(
    async (since, timeout) => {
      const busySelector =
        '.animate-pulse, .animate-spin, [role="progressbar"], [aria-busy="true"], [data-testid^="loading"], [data-testid$="-loading"], [data-testid*="-loading-"], [data-loading="true"]';
      const visible = (el) => {
        const r = el.getBoundingClientRect();
        return r.width > 0 && r.height > 0 && getComputedStyle(el).visibility !== "hidden";
      };
      const ready = () => {
        const main = document.getElementById("main-content");
        if (!main || main.innerText.trim().length < 20) return false;
        return ![...document.querySelectorAll(busySelector)].some(visible);
      };
      const deadline = performance.now() + timeout;
      let stableSince = null;
      while (performance.now() < deadline) {
        await new Promise((r) => requestAnimationFrame(() => r()));
        if (ready()) {
          if (stableSince === null) stableSince = Date.now();
          if (Date.now() - stableSince >= 300) return stableSince - since;
        } else stableSince = null;
        await new Promise((r) => setTimeout(r, 25));
      }
      return null;
    },
    sinceEpochMs,
    timeoutMs
  );
}

async function waitNetworkQuiet(state, fromMs, quietMs = 800, timeoutMs = 60000) {
  const t0 = Date.now();
  for (;;) {
    const rows = [...state.requests.values()].filter((r) => r.start >= fromMs && !r.persistent);
    const open = rows.filter((r) => r.end === null);
    const lastEnd = Math.max(fromMs, ...rows.filter((r) => r.end !== null).map((r) => r.end));
    if (!open.length && Date.now() - lastEnd >= quietMs) return Math.round(lastEnd - fromMs);
    if (Date.now() - t0 > timeoutMs) return null;
    await new Promise((r) => setTimeout(r, 100));
  }
}

function summarizeRequests(state, fromTs) {
  const rows = [...state.requests.values()].filter((r) => r.start !== null && r.start >= fromTs);
  const byKind = {};
  let bytes = 0;
  for (const r of rows) {
    byKind[r.kind] = (byKind[r.kind] || 0) + 1;
    bytes += r.bytes || 0;
  }
  const api = rows
    .filter((r) => r.kind === "api")
    .map((r) => ({
      path: r.path,
      method: r.method,
      startMs: Math.round(r.start - fromTs),
      durMs: r.end ? Math.round(r.end - r.start) : null,
      status: r.status,
      persistent: r.persistent,
      server: r.serverTiming || null,
    }))
    .sort((a, b) => a.startMs - b.startMs);
  const timed = api.filter((r) => r.server && !r.persistent);
  const sum = (k) => Math.round(timed.reduce((acc, r) => acc + (r.server[k] || 0), 0));
  const max = (k) => Math.round(Math.max(0, ...timed.map((r) => r.server[k] || 0)));
  const server = timed.length
    ? {
        timedRequests: timed.length,
        appMsSum: sum("app"),
        appMsMax: max("app"),
        dbExecMsSum: sum("db"),
        poolWaitMsSum: sum("pool"),
        poolWaitMsMax: max("pool"),
        sessionMsSum: sum("session"),
        sessionMsMax: max("session"),
        networkMsSum: Math.round(timed.reduce((acc, r) => acc + Math.max(0, (r.durMs || 0) - (r.server.app || 0)), 0)),
      }
    : null;
  return { counts: byKind, total: rows.length, bytes, api, server };
}

async function marks(page) {
  return page.evaluate(() => {
    const own = Array.isArray(window.__HMD_PERF__) ? window.__HMD_PERF__ : null;
    return { app: own, longTaskMs: Math.round(window.__PERF_PROBE__?.longTaskMs || 0) };
  });
}

async function measureStep(page, inst, label, action) {
  await page.evaluate(() => {
    if (window.__PERF_PROBE__) window.__PERF_PROBE__.longTaskMs = 0;
  });
  const startWall = Date.now();
  await action();
  const contentReadyMs = await waitContentReady(page, startWall);
  const networkQuietMs = await waitNetworkQuiet(inst.state, startWall);
  const m = await marks(page);
  return { label, contentReadyMs, networkQuietMs, ...summarizeRequests(inst.state, startWall), marks: m };
}

async function navigateClient(page, to) {
  await page.evaluate((target) => {
    history.pushState({}, "", target);
    window.dispatchEvent(new window.PopStateEvent("popstate"));
  }, to);
}

async function switchCompanyViaUi(page, companyId) {
  const buttons = await page.$$('[data-testid="button-company-selector"]');
  let clicked = false;
  for (const b of buttons) {
    if (await b.boundingBox()) {
      await b.click();
      clicked = true;
      break;
    }
  }
  assert.ok(clicked, "no visible company selector");
  await page.waitForSelector(`[data-testid="company-option-${companyId}"]`, { visible: true, timeout: 15000 });
  await page.click(`[data-testid="company-option-${companyId}"]`);
}

async function freshContext(browser, auth, companyId, profile) {
  const context = await browser.createBrowserContext();
  const page = await context.newPage();
  page.setDefaultTimeout(60000);
  await page.setViewport({ width: 1440, height: 900 });
  const host = new URL(site).hostname;
  for (const c of auth.cookies) {
    const [name, ...rest] = c.split("=");
    await context.setCookie({ name, value: rest.join("="), domain: host, path: "/", httpOnly: true });
  }
  await page.evaluateOnNewDocument(
    (id) => {
      try {
        localStorage.setItem("selectedCompanyId", String(id));
        localStorage.setItem("applicationLanguageOnboarded", "1");
      } catch {
        // Storage may be unavailable; the server session still holds the company.
      }
    },
    companyId
  );
  await page.evaluateOnNewDocument(READINESS_PROBE);
  const inst = await instrument(page);
  await throttle(inst.cdp, profile);
  return { context, page, inst };
}

async function dismissOnboarding(page) {
  if (await page.$('[data-testid="language-onboarding-en"]')) {
    await page.click('[data-testid="language-onboarding-en"]');
    await page.click('[data-testid="language-onboarding-continue"]');
  }
}

async function main() {
  const out = {
    sourceCommit: execFileSync("git", ["rev-parse", "HEAD"], { encoding: "utf8" }).trim(),
    measuredAt: new Date().toISOString(),
    environment:
      "Loopback app built from the checked-out commit; PostgreSQL 18 container capped at 0.5 vCPU/1 GB like production; Chrome network/CPU emulation per profile",
    profiles: Object.fromEntries(profiles.map((p) => [p, PROFILES[p]])),
    repeats,
    companies: {},
    switches: {},
    idle: null,
  };
  const browser = await puppeteer.launch({
    executablePath: process.env.ERP_PERF_CHROME_PATH || undefined,
    headless: true,
    args: ["--no-sandbox", "--disable-dev-shm-usage", "--disable-gpu", "--no-proxy-server"],
  });
  try {
    const auth = await apiLogin();
    const idOf = Object.fromEntries(auth.companies.map((c) => [c.companyCode, c.companyId]));
    for (const company of COMPANIES) {
      const companyId = idOf[company.code];
      if (!companyId) {
        out.companies[company.type] = { skipped: "fixture company absent" };
        continue;
      }
      out.companies[company.type] = {};
      for (const profile of profiles) {
        const samples = [];
        for (let i = 0; i < repeats; i++) {
          await setServerCompany(auth.cookie, companyId);
          const { context, page, inst } = await freshContext(browser, auth, companyId, profile);
          try {
            const cold = await measureStep(page, inst, "cold-load", () =>
              page.goto(site + company.landing, { waitUntil: "domcontentloaded" })
            );
            await dismissOnboarding(page);
            const warm = await measureStep(page, inst, "warm-reload", () =>
              page.reload({ waitUntil: "domcontentloaded" })
            );
            const navCold = await measureStep(page, inst, "navigate-unvisited", () =>
              navigateClient(page, company.pages[0])
            );
            const navOther = await measureStep(page, inst, "navigate-second-unvisited", () =>
              navigateClient(page, company.pages[1])
            );
            const navBack = await measureStep(page, inst, "navigate-visited", () =>
              navigateClient(page, company.pages[0])
            );
            samples.push({ cold, warm, navCold, navOther, navBack });
          } finally {
            await context.close();
          }
        }
        out.companies[company.type][profile] = { summary: summarize(samples), samples };
        console.log(company.type, profile, JSON.stringify(out.companies[company.type][profile].summary));
      }
    }
    for (const profile of profiles) {
      out.switches[profile] = {};
      for (const [fromCode, toCode] of SWITCH_PAIRS) {
        const key = `${fromCode}->${toCode}`;
        const samples = [];
        for (let i = 0; i < repeats; i++) {
          await setServerCompany(auth.cookie, idOf[fromCode]);
          const { context, page, inst } = await freshContext(browser, auth, idOf[fromCode], profile);
          try {
            await page.goto(site + "/", { waitUntil: "domcontentloaded" });
            await waitContentReady(page, Date.now());
            await dismissOnboarding(page);
            await new Promise((r) => setTimeout(r, 1500));
            const sw = await measureStep(page, inst, "company-switch", () =>
              switchCompanyViaUi(page, idOf[toCode])
            );
            const back = await measureStep(page, inst, "company-switch-back", () =>
              switchCompanyViaUi(page, idOf[fromCode])
            );
            samples.push({ sw, back });
          } finally {
            await context.close();
          }
        }
        out.switches[profile][key] = {
          summary: {
            switch: stepSummary(samples.map((s) => s.sw)),
            switchBack: stepSummary(samples.map((s) => s.back)),
          },
          samples,
        };
        console.log("switch", profile, key, JSON.stringify(out.switches[profile][key].summary));
      }
    }
    if (idleMs > 0) {
      const erpId = idOf["PHASE9-ERP"];
      await setServerCompany(auth.cookie, erpId);
      const { context, page, inst } = await freshContext(browser, auth, erpId, "loopback");
      try {
        await page.goto(site + "/", { waitUntil: "domcontentloaded" });
        await waitContentReady(page, Date.now());
        await new Promise((r) => setTimeout(r, 15000));
        const from = Date.now();
        await new Promise((r) => setTimeout(r, idleMs));
        const s = summarizeRequests(inst.state, from);
        const perPath = {};
        for (const r of s.api) perPath[r.path.split("?")[0]] = (perPath[r.path.split("?")[0]] || 0) + 1;
        out.idle = {
          windowMs: idleMs,
          requestsPerMinute: Number(((s.total * 60000) / idleMs).toFixed(1)),
          apiPerMinute: Number(((s.api.length * 60000) / idleMs).toFixed(1)),
          perPath,
          websockets: inst.state.log.filter((r) => r.websocket).length,
        };
        console.log("idle", JSON.stringify(out.idle));
      } finally {
        await context.close();
      }
    }
  } finally {
    await browser.close();
  }
  const file = path.resolve(process.env.ERP_PERF_OUTPUT || "artifacts/perf/company-workloads.json");
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, JSON.stringify(out, null, 2));
  console.log("wrote", file);
}

function stepSummary(steps) {
  return {
    contentReadyMs: { median: median(steps.map((s) => s.contentReadyMs)), p90: p90(steps.map((s) => s.contentReadyMs)) },
    networkQuietMs: { median: median(steps.map((s) => s.networkQuietMs)), p90: p90(steps.map((s) => s.networkQuietMs)) },
    requests: median(steps.map((s) => s.total)),
    apiRequests: median(steps.map((s) => s.counts.api || 0)),
    jsRequests: median(steps.map((s) => s.counts.js || 0)),
    kbTransferred: median(steps.map((s) => s.bytes / 1024)),
    longTaskMs: median(steps.map((s) => s.marks.longTaskMs)),
    serverAppMsMax: median(steps.map((s) => s.server?.appMsMax ?? NaN)),
    poolWaitMsMax: median(steps.map((s) => s.server?.poolWaitMsMax ?? NaN)),
    sessionMsMax: median(steps.map((s) => s.server?.sessionMsMax ?? NaN)),
  };
}
function summarize(samples) {
  return Object.fromEntries(
    ["cold", "warm", "navCold", "navOther", "navBack"].map((k) => [k, stepSummary(samples.map((s) => s[k]))])
  );
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
