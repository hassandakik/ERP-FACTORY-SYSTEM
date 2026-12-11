#!/usr/bin/env node
/**
 * Authenticated local UI performance baseline.
 *
 * Prepare a disposable, migrated loopback DB with
 * NODE_ENV=test DATABASE_URL=... ERP_SMOKE_USERNAME=... ERP_SMOKE_PASSWORD=...
 * node scripts/prepare-system-performance-browser-fixture.mjs
 *
 * Build and start the app with the same DB and credentials and
 * ENABLE_SCHEDULERS=false and BUILD_VERSION=$(git rev-parse HEAD).
 * Then run this file with ERP_PERF_BASE_URL,
 * ERP_SMOKE_USERNAME, ERP_SMOKE_PASSWORD and optionally ERP_PERF_CHROME_PATH.
 * ERP_PERF_OUTPUT_DIR defaults to artifacts/system-performance-phase1.
 *
 * User-visible timing ends after the required response or content plus two
 * animation frames. Cached route timings use controls as readiness markers.
 * Use the route-specific checks and raw samples when comparing runs.
 */
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import puppeteer from "puppeteer";
const site = (process.env.ERP_PERF_BASE_URL || "http://127.0.0.1:5000").replace(/\/$/, "");
if (!["127.0.0.1", "localhost", "[::1]"].includes(new URL(site).hostname))
  throw Error("This fixture benchmark requires a loopback server.");
if (!process.env.ERP_SMOKE_USERNAME || !process.env.ERP_SMOKE_PASSWORD)
  throw Error("ERP_SMOKE_USERNAME and ERP_SMOKE_PASSWORD are required.");
const outputDir = path.resolve(process.env.ERP_PERF_OUTPUT_DIR || "artifacts/system-performance-phase1");
fs.mkdirSync(outputDir, { recursive: true });
const resultsPath = path.join(outputDir, "browser-measurements.json");
const output = {
  sourceCommit: execFileSync("git", ["rev-parse", "HEAD"], {
    encoding: "utf8",
  }).trim(),
  measuredAt: new Date().toISOString(),
  environment: "Loopback app, real login, synthetic PostgreSQL fixture, built assets",
  viewport: { width: 1440, height: 900 },
  completed: false,
};
const nth = (values, p = 0.95) =>
  Number([...values].sort((a, b) => a - b)[Math.ceil(p * values.length) - 1].toFixed(2));
const row = '[data-testid^="row-bale-"]';
const id = (s) => '[data-testid="' + s + '"]';
const historyPath = "/api/factory/bales/stock-entry-history";
const pause = (ms) => new Promise((r) => setTimeout(r, ms));
const sha256 = (bytes) => createHash("sha256").update(bytes).digest("hex");
async function verifyBuild() {
  const response = await fetch(site + "/api/build-info", { cache: "no-store" });
  assert.equal(response.status, 200, "The running server must expose its build version");
  const buildInfo = await response.json();
  assert.equal(buildInfo.version, output.sourceCommit, "BUILD_VERSION must match the checked-out source commit");
  return {
    buildVersion: buildInfo.version,
    serverBundleSha256: sha256(fs.readFileSync("dist/index.js")),
  };
}
async function verifyAssets(assetPaths) {
  assert.ok(assetPaths.size > 0, "The browser must load assets from the running server");
  const root = path.resolve("dist/public");
  const assets = [];
  for (const assetPath of [...assetPaths].sort()) {
    const localPath = path.resolve(root, "." + decodeURIComponent(assetPath));
    assert.ok(localPath.startsWith(root + path.sep), "Asset must belong to dist/public");
    const response = await fetch(site + assetPath, { cache: "no-store" });
    assert.equal(response.status, 200, "Built asset failed to load");
    const served = Buffer.from(await response.arrayBuffer());
    const local = fs.readFileSync(localPath);
    const hash = sha256(served);
    assert.equal(hash, sha256(local), "Served asset differs from the local build at " + assetPath);
    assets.push({ path: assetPath, sha256: hash, bytes: served.length });
  }
  return assets;
}
async function paint(page) {
  await page.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))));
}
async function signIn(page) {
  await page.goto(site + "/login", { waitUntil: "domcontentloaded" });
  await page.waitForSelector(id("input-username"), { visible: true });
  await page.type(id("input-username"), process.env.ERP_SMOKE_USERNAME);
  await page.type(id("input-password"), process.env.ERP_SMOKE_PASSWORD);
  const login = page.waitForResponse(
    (r) => new URL(r.url()).pathname === "/api/auth/login" && r.request().method() === "POST"
  );
  await page.click(id("button-login"));
  assert.equal((await login).status(), 200);
  await page.waitForFunction(() => location.pathname != "/login" && document.getElementById("main-content"));
  await pause(700);
  if (await page.$(id("language-onboarding-en"))) {
    await page.click(id("language-onboarding-en"));
    await page.click(id("language-onboarding-continue"));
  }
  const session = await page.evaluate(async () => {
    let r = await fetch("/api/user/companies");
    if (!r.ok) throw Error("company list " + r.status);
    const company = (await r.json()).find((x) => x.companyCode === "PHASE9-FACTORY");
    if (!company) throw Error("test factory absent");
    r = await fetch("/api/auth/set-company", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ companyId: company.companyId }),
    });
    if (!r.ok) throw Error("company switch " + r.status);
    localStorage.setItem("selectedCompanyId", String(company.companyId));
    const me = await fetch("/api/auth/me");
    const body = await me.json();
    return {
      status: me.status,
      signedIn: Boolean(body.id),
      company: company.companyCode,
    };
  });
  assert.equal(session.status, 200);
  assert.equal(session.signedIn, true);
  return session;
}
async function changeToDay(page, day, prefix) {
  // Set To first: it temporarily makes the date range invalid on backward moves.
  await page.evaluate((day) => {
    const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set;
    for (const suffix of ["to", "from"]) {
      const field = document.getElementById("stock-entry-history-" + suffix);
      set.call(field, day);
      field.dispatchEvent(new Event("input", { bubbles: true }));
      field.dispatchEvent(new Event("change", { bubbles: true }));
    }
  }, day);
  await page.waitForFunction(
    (sel, p) => document.querySelector(sel + " td")?.textContent.startsWith(p),
    {},
    row,
    prefix
  );
  await paint(page);
}
async function scrollTrials(page) {
  return page.evaluate(async (sel) => {
    const doc = document.scrollingElement;
    const first = document.querySelector(sel);
    const canScroll = (n) =>
      n.scrollHeight > n.clientHeight + 100 && (n === doc || /auto|scroll/.test(getComputedStyle(n).overflowY));
    let scroller = first.parentElement;
    while (scroller && !canScroll(scroller)) scroller = scroller.parentElement;
    scroller = scroller || doc;
    const range = Math.min(scroller.scrollHeight - scroller.clientHeight, 4500);
    if (range < 800) throw Error("insufficient scrollable rows " + range);
    const scrollStart = Math.max(
      0,
      Math.min(
        scroller.scrollHeight - scroller.clientHeight - range,
        scroller.scrollTop + first.getBoundingClientRect().top - 150
      )
    );
    const gaps = [];
    let missing = 0;
    let sampled = 0;
    let previous = 0;
    await new Promise((resolve) => {
      let index = 0;
      const frame = (t) => {
        if (previous) gaps.push(t - previous);
        previous = t;
        const offset = index % 61 <= 30 ? (index % 61) / 30 : (60 - (index % 61)) / 30;
        scroller.scrollTop = scrollStart + offset * range;
        const table = first.closest("table").getBoundingClientRect();
        const sb = scroller === doc ? { top: 0, bottom: innerHeight } : scroller.getBoundingClientRect();
        const top = Math.max(0, sb.top, table.top),
          bottom = Math.min(innerHeight, sb.bottom, table.bottom);
        if (bottom - top > 35) {
          sampled++;
          const x = Math.max(1, Math.min(innerWidth - 2, table.left + 60));
          const y = (top + bottom) / 2;
          if (!document.elementsFromPoint(x, y).some((el) => el.closest(sel))) missing++;
        }
        if (++index < 122) requestAnimationFrame(frame);
        else resolve();
      };
      requestAnimationFrame(frame);
    });
    scroller.scrollTop = scrollStart;
    return {
      range: Math.round(range),
      gaps,
      sampled,
      missing,
      rows: document.querySelectorAll(sel).length,
    };
  }, row);
}
(async () => {
  output.build = await verifyBuild();
  const assetPaths = new Set();
  const chromium = await puppeteer.launch({
    executablePath: process.env.ERP_PERF_CHROME_PATH || undefined,
    headless: true,
    args: ["--no-sandbox", "--disable-setuid-sandbox", "--disable-dev-shm-usage", "--disable-gpu", "--no-proxy-server"],
  });
  const page = await chromium.newPage();
  page.setDefaultTimeout(12000);
  await page.setViewport({ width: 1440, height: 900 });
  const responses = [];
  page.on("response", (r) => {
    const u = new URL(r.url());
    if (u.origin === new URL(site).origin && u.pathname.startsWith("/assets/") && /\.(?:js|css)$/.test(u.pathname))
      assetPaths.add(u.pathname);
    if (u.pathname.startsWith("/api/"))
      responses.push({
        path: u.pathname,
        status: r.status(),
        method: r.request().method(),
        url: u.href,
      });
  });
  try {
    output.browser = await chromium.version();
    output.session = await signIn(page);
    const scenarios = [
      ["/factory/stock-entry", "button-stock-entry-history", "/api/factory/my-access"],
      ["/factory/daybook", "daybook-empty", "/api/factory/daybook"],
    ];
    output.hardNavigation = {};
    for (const [route, selector, endpoint] of scenarios) {
      const ms = [];
      for (let i = 0; i < 3; i++) {
        const req = page.waitForResponse((r) => new URL(r.url()).pathname === endpoint && r.ok());
        const t = performance.now();
        await page.goto(site + route, { waitUntil: "domcontentloaded" });
        const r = await req;
        await r.buffer();
        await page.waitForSelector(id(selector), { visible: true });
        await paint(page);
        assert.equal(new URL(page.url()).pathname, new URL(site + route).pathname);
        ms.push(+(performance.now() - t).toFixed(2));
      }
      output.hardNavigation[route] = {
        timingsMs: ms,
        p95Ms: nth(ms),
        medianMs: nth(ms, 0.5),
        selector,
        endpoint,
      };
      console.log(route, ms);
    }
    const cachedScenarios = [
      ["/factory/stock-entry", "button-stock-entry-history", "/api/factory/my-access"],
      ["/factory/daybook", "daybook-empty", "/api/factory/daybook"],
      ["/factory/accounts", "button-create-account", "/api/factory/accounts/list"],
      ["/factory/bales-hub", "tab-bales-history", "/api/factory/bales"],
    ];
    output.cachedClientNavigation = {};
    await page.goto(site + "/factory/stock-entry", {
      waitUntil: "domcontentloaded",
    });
    for (let round = 0; round <= 6; round++) {
      for (const [route, selector, endpoint] of cachedScenarios) {
        if (!output.cachedClientNavigation[route])
          output.cachedClientNavigation[route] = {
            selector,
            endpoint,
            samplesMs: [],
            requests: [],
          };
        const before = responses.length;
        const t = performance.now();
        await page.evaluate((route) => history.pushState({}, "", route), route);
        await page.waitForSelector(id(selector), { visible: true });
        await paint(page);
        assert.equal(new URL(page.url()).pathname, route);
        if (round) {
          const r = output.cachedClientNavigation[route];
          r.samplesMs.push(+(performance.now() - t).toFixed(2));
          r.requests.push(responses.slice(before).filter((x) => x.path === endpoint && x.status === 200).length);
        }
        console.log("round", round, route, "ok");
      }
    }
    await page.goto(site + "/factory/stock-entry", {
      waitUntil: "domcontentloaded",
    });
    await page.waitForSelector(id("button-stock-entry-history"), {
      visible: true,
    });
    await page.click(id("button-stock-entry-history"));
    await page.waitForSelector(id("button-view-detailed"), { visible: true });
    await page.click(id("button-view-detailed"));
    await page.waitForSelector("#stock-entry-history-to", { visible: true });
    const backdates = [];
    for (let i = 0; i < 10; i++) {
      const date = "2026-11-" + (i % 2 ? "10" : "09"),
        prefix = "PH1D" + (i % 2) + "-";
      const before = responses.length;
      const t = performance.now();
      await changeToDay(page, date, prefix);
      const ms = performance.now() - t;
      const count = await page.$$eval(row, (els) => els.length);
      assert.ok(count >= 300);
      backdates.push({
        day: date,
        rows: count,
        toPaintMs: +ms.toFixed(2),
        matchingFetches: responses
          .slice(before)
          .filter(
            (r) =>
              r.path === historyPath &&
              r.url.includes("startDate=" + date) &&
              r.url.includes("endDate=" + date) &&
              r.status === 200
          ).length,
      });
    }
    output.backdates = backdates;
    await paint(page);
    console.log("date trials", backdates);
    const trial = await scrollTrials(page);
    assert.ok(trial.sampled > 80);
    output.scroll = {
      travelPx: trial.range,
      frames: trial.gaps.length,
      contentSamples: trial.sampled,
      emptyHits: trial.missing,
      rows: trial.rows,
      p50FrameMs: nth(trial.gaps, 0.5),
      p95FrameMs: nth(trial.gaps),
      maxFrameMs: Math.max(...trial.gaps),
      framesOver50ms: trial.gaps.filter((v) => v > 50).length,
      rawFrameMs: trial.gaps.map((v) => +v.toFixed(2)),
    };
    await changeToDay(page, "2026-11-09", "PH1D0-");
    const before = await page.$$eval(row, (els) => els.length);
    assert.equal(before, 300);
    const t = performance.now();
    const next = page.waitForResponse((r) => {
      const u = new URL(r.url());
      return u.pathname === historyPath && u.searchParams.get("page") === "2" && r.ok();
    });
    await page.$eval(row + ":last-child", (el) => el.scrollIntoView({ block: "end" }));
    const nextReply = await next;
    await nextReply.buffer();
    await page.waitForFunction((sel) => document.querySelectorAll(sel).length === 432, {}, row);
    await paint(page);
    const pagination = await page.$$eval(row, (els) => {
      const refs = els.map((el) => el.cells[0].textContent);
      return {
        total: refs.length,
        unique: new Set(refs).size,
        allOnSelectedDate: refs.every((ref) => ref.startsWith("PH1D0-")),
      };
    });
    assert.equal(pagination.unique, 432);
    assert.equal(pagination.allOnSelectedDate, true);
    output.pagination = {
      firstPageRows: before,
      ...pagination,
      scrollToLastPagePaintMs: +(performance.now() - t).toFixed(2),
    };
    console.log("pagination", output.pagination);
    output.apiErrors = responses.filter((r) => r.status >= 400).map(({ path, status }) => ({ path, status }));
    assert.equal(output.scroll.emptyHits, 0, "Detailed rows disappeared during scrolling");
    assert.equal(
      output.apiErrors.filter((row) => row.path === historyPath).length,
      0,
      "A measured stock history request failed"
    );
    assert.deepEqual(await verifyBuild(), output.build, "The running build changed during measurement");
    output.build.assets = await verifyAssets(assetPaths);
    output.completed = true;
    console.log("scroll", JSON.stringify({ ...output.scroll, rawFrameMs: undefined }), output.apiErrors);
  } catch (e) {
    console.error(e.message, await page.url());
    output.error = e.message;
    throw e;
  } finally {
    fs.writeFileSync(resultsPath, JSON.stringify(output, null, 2));
    await chromium.close();
  }
})().catch((e) => {
  console.error(e.message);
  process.exitCode = 1;
});
