#!/usr/bin/env node
/**
 * Rendered translation audit: signs in to every workspace, opens each static route of the route
 * inventory (and each tab on it) in Arabic and French, and lists the interface text a user still
 * reads in English. The static checks (audit-i18n-raw-literals, audit-i18n-coverage) read source;
 * this one sees what the screen really shows, so run it after a large interface change.
 *
 * Text that came from an API response is business data and is not reported. Arabic is judged by its
 * script. French shares the Latin script, so there a text is reported when the same route shows
 * exactly the same words in English and no catalog lists those words as valid French.
 *
 * Needs the same disposable server and fixtures as scripts/audit-mobile-rendered.mjs:
 *   ERP_AUDIT_BASE_URL (default http://127.0.0.1:5000, local only), ERP_E2E_*, ERP_SMOKE_*
 *   ERP_AUDIT_CHROME_PATH   Chrome/Chromium executable (default: Puppeteer's browser)
 *   --workspaces erp,pos  --routes /a,/b  --languages ar,fr  --out DIR
 *
 * Writes DIR/results.json and DIR/summary.json. It reports; it does not fail on findings.
 */
import fs from "node:fs";
import path from "node:path";
import puppeteer from "puppeteer";

import { collectCatalogEntries } from "./lib/i18n-catalog-entries.mjs";
import { discoverDuoRouteInventory } from "./lib/iphone-duo-route-inventory.mjs";
import { untranslatedTexts } from "./lib/i18n-rendered-text.mjs";

const args = process.argv.slice(2);
const list = (name, fallback = "") => {
  const index = args.indexOf(`--${name}`);
  return (index >= 0 ? args[index + 1] : fallback).split(",").filter(Boolean);
};
const BASE = (process.env.ERP_AUDIT_BASE_URL || "http://127.0.0.1:5000").replace(/\/$/, "");
if (!["127.0.0.1", "localhost", "[::1]"].includes(new URL(BASE).hostname)) {
  throw new Error("The rendered audit signs in with fixture users; run it against a local disposable server only.");
}
const OUT = path.resolve(list("out", "artifacts/i18n-rendered-audit")[0]);
const LANGUAGES = list("languages", "ar,fr");
const WORKSPACES = list("workspaces");
const ROUTES = list("routes");
const MAX_TABS = 14;
const PAGES = 8;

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
  await page.waitForSelector('[data-testid="input-username"]', { timeout: 30000 });
  await page.type('[data-testid="input-username"]', username);
  await page.type('[data-testid="input-password"]', password);
  await page.click('[data-testid="button-login"]');
  await page.waitForFunction(() => location.pathname !== "/login" && document.getElementById("main-content"), {
    timeout: 45000,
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

/** Quiet network, no spinner, then one paint. */
async function settle(page) {
  await page.waitForNetworkIdle({ idleTime: 250, concurrency: 2, timeout: 5000 }).catch(() => undefined);
  await page
    .waitForFunction(() => !document.querySelector('[aria-busy="true"], .animate-spin'), { timeout: 3000, polling: 100 })
    .catch(() => undefined);
  await new Promise((resolve) => setTimeout(resolve, 120));
}

/** Runs in the page: every visible text and translatable attribute outside protected business data. */
function readVisibleTexts() {
  const PROTECTED =
    "code,pre,script,style,[data-no-translate],[data-business-value],[data-business-row],[data-stock-name]," +
    "[data-stock-group],[data-account-name],[data-article-code]";
  const texts = new Set();
  const visible = (element) => element.checkVisibility?.({ visibilityProperty: true }) ?? true;
  const walker = document.createTreeWalker(document.body, window.NodeFilter.SHOW_TEXT);
  while (walker.nextNode()) {
    const parent = walker.currentNode.parentElement;
    const text = walker.currentNode.nodeValue.replace(/\s+/g, " ").trim();
    if (text && parent && !parent.closest(PROTECTED) && visible(parent)) texts.add(text);
  }
  for (const attribute of ["placeholder", "title", "aria-label", "alt"]) {
    for (const element of document.querySelectorAll(`[${attribute}]`)) {
      const text = element.getAttribute(attribute).replace(/\s+/g, " ").trim();
      if (text && !element.closest(PROTECTED) && visible(element)) texts.add(text);
    }
  }
  return [...texts];
}

function collectStrings(value, into) {
  if (typeof value === "string") into.add(value.replace(/\s+/g, " ").trim());
  else if (Array.isArray(value)) value.forEach((item) => collectStrings(item, into));
  else if (value && typeof value === "object") Object.values(value).forEach((item) => collectStrings(item, into));
}

async function openPage(context, data) {
  const page = await context.newPage();
  await page.setViewport({ width: 1440, height: 900 });
  // Requests made by the service worker would escape the filter below.
  await page.setBypassServiceWorker(true);
  await page.setRequestInterception(true);
  page.on("request", (request) => {
    // Screen sharing keeps connections open, and a session may hold only six: pages would wait on each other.
    const skip =
      ["image", "font", "media", "eventsource"].includes(request.resourceType()) ||
      new URL(request.url()).pathname.startsWith("/api/screen-feed/");
    (skip ? request.abort() : request.continue()).catch(() => undefined);
  });
  page.on("response", async (response) => {
    if (!new URL(response.url()).pathname.startsWith("/api/")) return;
    const body = await response.json().catch(() => null);
    collectStrings(body, data);
  });
  page.on("dialog", (dialog) => dialog.dismiss().catch(() => undefined));
  return page;
}

/** A busy machine can stall a first load, so one more try before the run fails. */
async function open(page, url) {
  const options = { waitUntil: "domcontentloaded", timeout: 60000 };
  await page.goto(url, options).catch(() => page.goto(url, options));
}

async function changeLanguage(context, language) {
  const page = await openPage(context, new Set());
  await open(page, BASE);
  await page.evaluate(async (preferredLanguage) => {
    const response = await fetch("/api/language-preference", {
      method: "PUT",
      credentials: "include",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ preferredLanguage }),
    });
    if (!response.ok) throw new Error(`Language change failed (${response.status})`);
    localStorage.setItem("erp.application-language", preferredLanguage);
  }, language);
  await page.close();
}

async function readRoute(page, route) {
  const texts = new Set();
  // Navigate inside the app: a full reload per screen would cost most of the run.
  await page.evaluate((next) => {
    history.pushState(null, "", next);
    window.dispatchEvent(new window.PopStateEvent("popstate"));
  }, route);
  await settle(page);
  const read = async () => (await page.evaluate(readVisibleTexts)).forEach((text) => texts.add(text));
  await read();
  const tabs = Math.min(await page.$$eval('[role="tab"]', (all) => all.length), MAX_TABS);
  for (let index = 1; index < tabs; index += 1) {
    const tab = (await page.$$('[role="tab"]'))[index];
    if (!tab) break;
    await tab.click().catch(() => undefined);
    await settle(page);
    await read();
  }
  const landed = await page.evaluate(() => location.pathname);
  return { texts: [...texts], landed };
}

/** Words some catalog gives as the French for the same English ("Date", "Total", "Transactions"). */
function sameInFrench() {
  const entries = collectCatalogEntries(path.resolve("client/src/i18n"));
  return new Set(entries.filter((entry) => entry.fr.text.trim() === entry.en.trim()).map((entry) => entry.en.trim()));
}

async function auditRoutes(context, group, routes, language) {
  const data = new Set();
  const page = await openPage(context, data);
  await open(page, `${BASE}${routes[0]}`);
  await settle(page);
  const shown = await page.evaluate(() => document.documentElement.lang);
  if (!shown.startsWith(language)) throw new Error(`${group.workspace} opened in "${shown}", expected "${language}"`);
  const screens = [];
  for (const route of routes) {
    const screen = await readRoute(page, route).catch((error) => ({ texts: [], error: String(error).slice(0, 200) }));
    screens.push({ workspace: group.workspace, route, language, ...screen });
  }
  await page.close();
  console.log(`${group.workspace} ${language}: ${screens.length} screens`);
  return { screens, data };
}

const { groups } = await discoverDuoRouteInventory();
const selected = groups.filter((group) => !WORKSPACES.length || WORKSPACES.includes(group.workspace));
const browser = await puppeteer.launch({
  headless: true,
  executablePath: process.env.ERP_AUDIT_CHROME_PATH || undefined,
  args: [
    "--no-sandbox",
    "--disable-setuid-sandbox",
    // Pages are read side by side; the browser would pause the ones in the background.
    "--disable-renderer-backgrounding",
    "--disable-background-timer-throttling",
    "--disable-backgrounding-occluded-windows",
  ],
});
const outcomes = [];
try {
  // One sign-in per workspace: the login limiter refuses more.
  const workspaces = [];
  for (const group of selected) {
    const routes = group.static.filter((route) => !ROUTES.length || ROUTES.includes(route));
    if (!routes.length) continue;
    const context = await browser.createBrowserContext();
    const page = await openPage(context, new Set());
    await signIn(page, SESSIONS[group.workspace]);
    await page.close();
    workspaces.push({ context, group, routes });
  }
  // The language is saved on the account, so one language at a time.
  for (const language of ["en", ...LANGUAGES]) {
    const queue = [];
    for (const { context, group, routes } of workspaces) {
      await changeLanguage(context, language);
      for (let start = 0; start < routes.length; start += 20) {
        queue.push([context, group, routes.slice(start, start + 20), language]);
      }
    }
    const worker = async () => {
      for (let job = queue.shift(); job; job = queue.shift()) outcomes.push(await auditRoutes(...job));
    };
    await Promise.all(Array.from({ length: PAGES }, worker));
  }
} finally {
  await browser.close();
}

const english = new Map();
const data = new Set();
for (const outcome of outcomes) {
  for (const value of outcome.data) data.add(value);
  for (const screen of outcome.screens) {
    if (screen.language === "en") english.set(`${screen.workspace} ${screen.route}`, new Set(screen.texts));
  }
}
const validFrench = sameInFrench();
const results = outcomes
  .flatMap((outcome) => outcome.screens)
  .filter((screen) => screen.language !== "en")
  .map(({ texts, ...screen }) => ({
    ...screen,
    read: texts.length,
    untranslated: untranslatedTexts({
      texts,
      language: screen.language,
      data,
      english: english.get(`${screen.workspace} ${screen.route}`) ?? new Set(),
      validFrench,
    }),
  }));
const summary = {
  screens: results.length,
  screensWithEnglish: results.filter((result) => result.untranslated.length).length,
  errors: results.filter((result) => result.error).length,
  distinctTexts: Object.fromEntries(
    LANGUAGES.map((language) => [
      language,
      new Set(results.filter((r) => r.language === language).flatMap((r) => r.untranslated)).size,
    ]),
  ),
};
fs.mkdirSync(OUT, { recursive: true });
fs.writeFileSync(path.join(OUT, "results.json"), `${JSON.stringify(results, null, 1)}\n`);
fs.writeFileSync(path.join(OUT, "summary.json"), `${JSON.stringify(summary, null, 1)}\n`);
console.log(JSON.stringify(summary));
