#!/usr/bin/env node
/**
 * Rendered phone audit: signs in as the right role for each shell, opens every static route of the
 * route inventory at phone sizes and records layout findings measured in a real browser (jsdom cannot
 * lay out). This is the tool behind docs/ui/mobile-audit-2026-12-round-3.md; run it before and after a
 * mobile change and compare the summaries.
 *
 * Needs a production build served against a disposable database prepared like the round-3 audit:
 * scripts/prepare-browser-e2e-fixture.mjs, scripts/prepare-browser-smoke-fixture.mjs (with
 * ERP_DUO_CREATE_FIXTURES=1) and, for real rows, scripts/seed-training-demo-data.mjs.
 *
 *   ERP_AUDIT_BASE_URL       default http://127.0.0.1:5000 (local only)
 *   ERP_E2E_USERNAME / ERP_E2E_PASSWORD           Developer for PHASE7 ERP, Factory, Retail, SP
 *   ERP_E2E_POS_USERNAME / ERP_E2E_POS_PASSWORD   POS role for the POS shell (PHASE7-ERP)
 *   ERP_SMOKE_USERNAME / ERP_SMOKE_PASSWORD       Developer for PHASE9 Properties; `<user>_duo_pos` for Retail POS
 *   --widths 360,320  --workspaces erp,pos  --routes /a,/b  --out DIR  --shots
 *
 * Writes DIR/results.jsonl (one line per screen), DIR/results.json and DIR/summary.json. It reports;
 * it does not fail on findings.
 */
import fs from "node:fs";
import path from "node:path";
import puppeteer from "puppeteer";

import { discoverDuoRouteInventory } from "./lib/iphone-duo-route-inventory.mjs";
import { measureBottomClearance, measureMobileScreen } from "./lib/mobile-rendered-checks.mjs";

const args = process.argv.slice(2);
const arg = (name, fallback) => {
  const index = args.indexOf(`--${name}`);
  return index >= 0 ? args[index + 1] : fallback;
};
const BASE = (process.env.ERP_AUDIT_BASE_URL || "http://127.0.0.1:5000").replace(/\/$/, "");
const baseUrl = new URL(BASE);
if (baseUrl.protocol !== "http:" || !["127.0.0.1", "localhost", "[::1]"].includes(baseUrl.hostname)) {
  throw new Error("The rendered audit signs in with fixture users; run it against a local disposable server only.");
}
const OUT = path.resolve(arg("out", "artifacts/mobile-rendered-audit"));
const WIDTHS = arg("widths", "360,320").split(",").map(Number);
const ONLY_WORKSPACES = arg("workspaces", "");
const ONLY_ROUTES = arg("routes", "");
const SHOTS = args.includes("--shots");

const env = (name) => process.env[name] || "";
const developer = [env("ERP_E2E_USERNAME"), env("ERP_E2E_PASSWORD")];
const SESSIONS = {
  erp: [...developer, "PHASE7-ERP"],
  factory: [...developer, "PHASE7-FACTORY"],
  "supplier-partner": [...developer, "PHASE7-SP"],
  "retail-admin": [...developer, "PHASE7-RETAIL"],
  pos: [env("ERP_E2E_POS_USERNAME"), env("ERP_E2E_POS_PASSWORD"), "PHASE7-ERP"],
  properties: [env("ERP_SMOKE_USERNAME"), env("ERP_SMOKE_PASSWORD"), "PHASE9-PROPERTIES"],
  "retail-pos": [`${env("ERP_SMOKE_USERNAME")}_duo_pos`, env("ERP_SMOKE_PASSWORD"), "PHASE9-RETAIL"],
};

async function signIn(page, [username, password, companyCode]) {
  if (!username || !password) throw new Error(`Missing credentials for ${companyCode}`);
  await page.goto(`${BASE}/login`, { waitUntil: "domcontentloaded" });
  await page.type('[data-testid="input-username"]', username);
  await page.type('[data-testid="input-password"]', password);
  await page.click('[data-testid="button-login"]');
  await page.waitForFunction(() => location.pathname !== "/login" && document.getElementById("main-content"), {
    timeout: 30000,
  });
  await page.evaluate(async (code) => {
    const companies = await (await fetch("/api/user/companies", { credentials: "include" })).json();
    const company = companies.find((entry) => entry.companyCode === code);
    if (!company) throw new Error(`Company ${code} is unavailable`);
    const response = await fetch("/api/auth/set-company", {
      method: "POST",
      credentials: "include",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ companyId: company.companyId }),
    });
    if (!response.ok) throw new Error(`Company switch failed (${response.status})`);
    localStorage.setItem("selectedCompanyId", String(company.companyId));
  }, companyCode);
}

async function settle(page) {
  await page.waitForNetworkIdle({ idleTime: 500, timeout: 15000 }).catch(() => undefined);
  await page
    .waitForFunction(() => !document.querySelector('[aria-busy="true"], .animate-spin'), { timeout: 8000 })
    .catch(() => undefined);
  await new Promise((resolve) => setTimeout(resolve, 300));
}

async function auditScreen(page, route) {
  try {
    await page.goto(`${BASE}${route}`, { waitUntil: "domcontentloaded", timeout: 30000 });
    await settle(page);
    const result = await page.evaluate(measureMobileScreen);
    const hidden = await measureBottomClearance(page);
    if (hidden) result.findings.push({ kind: "under-bottom-nav", detail: `last row ${hidden.hidden}px under the bottom nav` });
    return result;
  } catch (error) {
    return { findings: [{ kind: "error", detail: String(error?.message ?? error).slice(0, 200) }], path: route };
  }
}

const inventory = await discoverDuoRouteInventory();
fs.mkdirSync(OUT, { recursive: true });
fs.rmSync(path.join(OUT, "results.jsonl"), { force: true });
const browser = await puppeteer.launch({ headless: true, args: ["--no-sandbox", "--disable-setuid-sandbox"] });
const results = [];
try {
  for (const group of inventory.groups) {
    if (ONLY_WORKSPACES && !ONLY_WORKSPACES.split(",").includes(group.workspace)) continue;
    for (const width of WIDTHS) {
      const context = await browser.createBrowserContext();
      const page = await context.newPage();
      await page.setViewport({ width, height: width <= 320 ? 640 : 780, isMobile: true, hasTouch: true });
      await signIn(page, SESSIONS[group.workspace]);
      for (const route of group.static) {
        if (ONLY_ROUTES && !ONLY_ROUTES.split(",").includes(route)) continue;
        const record = { workspace: group.workspace, width, route, ...(await auditScreen(page, route)) };
        results.push(record);
        fs.appendFileSync(path.join(OUT, "results.jsonl"), `${JSON.stringify(record)}\n`);
        if (SHOTS && record.findings.length) {
          const name = `${group.workspace}_${width}_${route.replace(/[^a-z0-9]+/gi, "_")}.png`;
          await page.screenshot({ path: path.join(OUT, name) }).catch(() => undefined);
        }
        console.log(`${group.workspace} ${width} ${route} ${record.findings.length}`);
      }
      await context.close();
    }
  }
} finally {
  await browser.close();
}

const byKind = {};
for (const record of results) for (const finding of record.findings) byKind[finding.kind] = (byKind[finding.kind] ?? 0) + 1;
const summary = { screens: results.length, screensWithFindings: results.filter((r) => r.findings.length).length, byKind };
fs.writeFileSync(path.join(OUT, "results.json"), `${JSON.stringify(results, null, 1)}\n`);
fs.writeFileSync(path.join(OUT, "summary.json"), `${JSON.stringify(summary, null, 1)}\n`);
console.log(JSON.stringify(summary));
