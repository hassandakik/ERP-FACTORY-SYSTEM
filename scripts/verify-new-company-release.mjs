#!/usr/bin/env node
/**
 * A release must work for a customer who starts from nothing.
 *
 *   DATABASE_URL=... node scripts/verify-new-company-release.mjs
 *
 * On a freshly migrated, EMPTY disposable database it starts the built server,
 * creates one new company of each type (the first one gets number 1), opens
 * the main pages of each and fails on a server error, a figure that is
 * "Unavailable", or a name that belongs to the owner's own companies.
 * Needs a built server (npm run build) and Chrome.
 */
import { spawn } from "node:child_process";
import { randomBytes } from "node:crypto";
import path from "node:path";
import process from "node:process";
import { fileURLToPath } from "node:url";
import bcrypt from "bcryptjs";
import pg from "pg";
import puppeteer from "puppeteer";

import { NEW_COMPANIES, pageProblems } from "./lib/new-company-release.mjs";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const PORT = process.env.NEW_COMPANY_CHECK_PORT ?? "5098";
const BASE_URL = `http://127.0.0.1:${PORT}`;
const PAGE_TIMEOUT_MS = 30_000;
const QUIET_MS = 800;
const USERNAME = "new_company_check";
const PASSWORD = randomBytes(18).toString("base64url");

/** The first company and its first user, as a new installation gets them. */
async function createFirstCompany(databaseUrl) {
  const client = new pg.Client({ connectionString: databaseUrl });
  await client.connect();
  try {
    const existing = await client.query("SELECT count(*)::int AS n FROM companies");
    if (existing.rows[0].n > 0) throw new Error("The database already has companies; use a fresh one");
    const company = await client.query(
      `INSERT INTO companies (code, name, company_type, base_currency) VALUES ('NEW-ERP', 'New erp', 'erp', 'USD') RETURNING id`
    );
    const user = await client.query("INSERT INTO users (username, password, active) VALUES ($1, $2, true) RETURNING id", [
      USERNAME,
      await bcrypt.hash(PASSWORD, 10),
    ]);
    await client.query("INSERT INTO user_company_roles (user_id, company_id, role) VALUES ($1, $2, 'Developer')", [
      user.rows[0].id,
      company.rows[0].id,
    ]);
    if (company.rows[0].id !== 1) throw new Error(`The first company got number ${company.rows[0].id}, not 1`);
  } finally {
    await client.end();
  }
}

function startServer() {
  const child = spawn(
    process.execPath,
    ["--expose-gc", "--import", "./server/startupPreload.mjs", "--import", "./server/runtimeMemoryGuard.mjs", "dist/index.js"],
    {
      cwd: ROOT,
      env: {
        ...process.env,
        NODE_ENV: "test",
        CSRF_ENFORCE: "0",
        PORT,
        ENABLE_SCHEDULERS: "false",
        LOGIN_RATE_LIMIT_MAX: "100000",
        API_RATE_LIMIT_MAX: "100000",
        API_RATE_LIMIT_WRITE_MAX: "100000",
        API_RATE_LIMIT_ACCESS_MAX: "100000",
        API_RATE_LIMIT_ANON_MAX: "100000",
      },
      stdio: ["ignore", "pipe", "pipe"],
    }
  );
  let output = "";
  child.stdout.on("data", (data) => (output += data));
  child.stderr.on("data", (data) => (output += data));
  return { child, output: () => output };
}

async function waitForServer(server) {
  const deadline = Date.now() + 180_000;
  while (Date.now() < deadline && server.child.exitCode === null) {
    const healthy = await fetch(`${BASE_URL}/api/health/db`).then((response) => response.ok, () => false);
    if (healthy) return;
    await new Promise((resolve) => setTimeout(resolve, 500));
  }
  throw new Error(`The server did not start:\n${server.output().slice(-4000)}`);
}

/** Calls the API as the signed-in page; throws on a refusal. */
async function api(page, method, url, body) {
  const reply = await page.evaluate(
    async (request) => {
      const response = await fetch(request.url, {
        method: request.method,
        credentials: "include",
        headers: { "content-type": "application/json" },
        body: request.body ? JSON.stringify(request.body) : undefined,
      });
      return { status: response.status, text: await response.text() };
    },
    { method, url, body }
  );
  if (reply.status >= 400) throw new Error(`${method} ${url} -> ${reply.status} ${reply.text.slice(0, 300)}`);
  return JSON.parse(reply.text);
}

async function signIn(page) {
  await page.goto(`${BASE_URL}/login`, { waitUntil: "domcontentloaded", timeout: PAGE_TIMEOUT_MS });
  await api(page, "POST", "/api/auth/login", { username: USERNAME, password: PASSWORD });
  const me = await api(page, "GET", "/api/auth/me");
  await page.evaluate((id) => {
    localStorage.setItem(`application-language-onboarding:v1:${id}`, "completed");
  }, me.id ?? me.user?.id);
}

/**
 * Runs in the page before its own code: lists the API reads still under way, so
 * the check knows when the page has everything. The screen feed and presence
 * calls stay open by design; no page waits for them.
 */
function trackPageReads() {
  const original = window.fetch;
  const reads = { waiting: new Map(), lastChange: Date.now() };
  window.__pageReads = reads;
  window.fetch = async (...args) => {
    const address = new URL(args[0] instanceof Request ? args[0].url : String(args[0]), location.href);
    const heldOpen = /^\/api\/(screen-feed|user-presence)(\/|$)/.test(address.pathname);
    if (heldOpen || !address.pathname.startsWith("/api/")) return original(...args);
    const key = Symbol(address.pathname);
    reads.waiting.set(key, address.pathname + address.search);
    try {
      return await original(...args);
    } finally {
      reads.waiting.delete(key);
      reads.lastChange = Date.now();
    }
  };
}

async function waitForPageReads(page) {
  const settled = (quiet) => {
    const reads = window.__pageReads;
    return reads.waiting.size === 0 && Date.now() - reads.lastChange > quiet;
  };
  try {
    await page.waitForFunction(settled, { timeout: PAGE_TIMEOUT_MS, polling: 100 }, QUIET_MS);
  } catch (error) {
    const waiting = await page.evaluate(() => [...window.__pageReads.waiting.values()].join(", ")).catch(() => "");
    throw new Error(`${error.message}; still waiting for ${waiting}`, { cause: error });
  }
}

/** Opens one page and returns what is wrong with it. */
async function checkPage(page, url) {
  const failedRequests = [];
  const onResponse = (response) => {
    if (response.status() >= 500) failedRequests.push(`${response.status()} ${response.url().replace(BASE_URL, "")}`);
  };
  const shownText = () => page.evaluate(() => document.body.innerText);
  page.on("response", onResponse);
  try {
    await page.goto(BASE_URL + url, { waitUntil: "domcontentloaded", timeout: PAGE_TIMEOUT_MS });
    await page.waitForSelector("#main-content", { timeout: PAGE_TIMEOUT_MS });
    await waitForPageReads(page);
    return pageProblems({ text: await shownText(), failedRequests });
  } catch (error) {
    const text = await shownText().catch(() => "");
    return [...pageProblems({ text, failedRequests }), `did not finish loading: ${error.message}`];
  } finally {
    page.off("response", onResponse);
  }
}

async function checkCompany(browser, company, companyId) {
  const context = await browser.createBrowserContext();
  const page = await context.newPage();
  await page.setViewport({ width: 1440, height: 900 });
  await page.evaluateOnNewDocument(trackPageReads);
  await signIn(page);
  await api(page, "POST", "/api/auth/set-company", { companyId });
  await page.evaluate((id) => localStorage.setItem("selectedCompanyId", String(id)), companyId);
  const problems = [];
  for (const url of company.reads) {
    await api(page, "GET", url).catch((error) => problems.push(error.message));
  }
  for (const url of company.pages) {
    const found = await checkPage(page, url);
    console.log([`${found.length ? "FAIL" : "ok  "} ${company.type} ${url}`, ...found].join("\n       "));
    problems.push(...found.map((problem) => `${url}: ${problem}`));
  }
  await context.close();
  return problems.map((problem) => `${company.type} (company ${companyId}) ${problem}`);
}

/** Adds one company of every other type through the API, as an owner would. */
async function createOtherCompanies(browser) {
  const page = await browser.newPage();
  await signIn(page);
  await api(page, "POST", "/api/auth/set-company", { companyId: 1 });
  const ids = { erp: 1 };
  for (const { type } of NEW_COMPANIES) {
    if (type in ids) continue;
    const created = await api(page, "POST", "/api/companies", {
      code: `NEW-${type}`.toUpperCase().slice(0, 20),
      name: `New ${type.replace("_", " ")}`,
      companyType: type,
      parentCompanyId: null,
      baseCurrency: "USD",
    });
    ids[type] = created.id;
  }
  await page.close();
  return ids;
}

async function checkRelease() {
  const browser = await puppeteer.launch({ headless: true, args: ["--no-sandbox", "--disable-setuid-sandbox"] });
  try {
    const ids = await createOtherCompanies(browser);
    const checks = NEW_COMPANIES.map((company) => checkCompany(browser, company, ids[company.type]));
    return (await Promise.all(checks)).flat();
  } finally {
    await browser.close();
  }
}

async function main() {
  const databaseUrl = process.env.DATABASE_URL;
  if (!databaseUrl) throw new Error("DATABASE_URL (a fresh disposable database) is required");
  const { hostname } = new URL(databaseUrl);
  if (!["localhost", "127.0.0.1", "[::1]"].includes(hostname)) {
    throw new Error(`Refusing to create companies on a non-local database host (${hostname})`);
  }
  await createFirstCompany(databaseUrl);
  const server = startServer();
  try {
    await waitForServer(server);
    const problems = await checkRelease();
    if (problems.length === 0) {
      console.log("New-company check passed: every company type works from empty");
      return;
    }
    console.error(`New-company check FAILED:\n- ${problems.join("\n- ")}`);
    process.exitCode = 1;
  } finally {
    server.child.kill("SIGTERM");
  }
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
