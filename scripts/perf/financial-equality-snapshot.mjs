#!/usr/bin/env node
/**
 * Financial and inventory equality snapshot (performance programme, Phase 0).
 *
 * Captures, for every company the user can open, the responses of the
 * financial and inventory read endpoints (trial balance, balance sheet, P&L,
 * net profit, party balances, stock, daybook, company-type reports), and
 * stores a canonical hash of each. Run it before and after a performance
 * change against the same database and compare: any difference in a balance,
 * quantity, value or row means the change altered results.
 *
 * It reads through HTTP as a signed-in user, so authentication, permissions,
 * RLS and the real balance and stock engines are all exercised, and the
 * snapshot stays valid when later phases change queries or RLS internals.
 * It never writes: only GET requests (plus the session company switch).
 *
 *   node scripts/perf/financial-equality-snapshot.mjs --out before.json
 *   node scripts/perf/financial-equality-snapshot.mjs --out after.json
 *   node scripts/perf/financial-equality-snapshot.mjs --compare before.json after.json
 *
 * Environment:
 *   ERP_EQUALITY_BASE_URL       default http://127.0.0.1:5000 (loopback only,
 *                               unless ERP_EQUALITY_ALLOW_REMOTE=1 for a staging copy)
 *   ERP_SMOKE_USERNAME / ERP_SMOKE_PASSWORD
 *   ERP_EQUALITY_AS_OF          report end date, default today (fix it when comparing runs)
 *   ERP_EQUALITY_FROM           report start date, default 2000-01-01
 *   ERP_EQUALITY_REPEATS        reads per endpoint (default 1); the snapshot keeps the
 *                               median time in `ms` (never compared) and flags `unstable`
 *                               when a repeat read returned different content
 *
 * Each endpoint stores an ordered hash (exact response) and an order-free
 * hash (arrays sorted canonically). Comparison fails on an order-free change
 * and reports ordered-only changes separately, since an unordered SQL result
 * may legitimately come back in a different order.
 */
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import fs from "node:fs";

const args = process.argv.slice(2);

if (args[0] === "--compare") {
  process.exit(compare(args[1], args[2]));
}

const site = (process.env.ERP_EQUALITY_BASE_URL || "http://127.0.0.1:5000").replace(/\/$/, "");
const host = new URL(site).hostname;
if (!["127.0.0.1", "localhost"].includes(host) && process.env.ERP_EQUALITY_ALLOW_REMOTE !== "1") {
  throw new Error("Refusing a non-loopback target without ERP_EQUALITY_ALLOW_REMOTE=1 (use a staging copy, never production).");
}
const username = process.env.ERP_SMOKE_USERNAME || "";
const password = process.env.ERP_SMOKE_PASSWORD || "";
assert.ok(username && password, "ERP_SMOKE_USERNAME and ERP_SMOKE_PASSWORD are required");
const outIndex = args.indexOf("--out");
const outFile = outIndex >= 0 ? args[outIndex + 1] : "equality-snapshot.json";
const asOf = process.env.ERP_EQUALITY_AS_OF || new Date().toISOString().slice(0, 10);
const from = process.env.ERP_EQUALITY_FROM || "2000-01-01";
const year = asOf.slice(0, 4);
const repeats = Math.max(1, Number(process.env.ERP_EQUALITY_REPEATS || 1));

// Each report names its period parameters differently; send every spelling.
const range = new URLSearchParams({
  startDate: from,
  endDate: asOf,
  fromDate: from,
  toDate: asOf,
  from,
  to: asOf,
}).toString();

/** Endpoints every company type is checked against; a 403/404 is recorded, not an error. */
const COMMON = [
  `/api/accounting/trial-balance?${range}&asOf=${asOf}`,
  `/api/reports/balance-sheet?asOf=${asOf}&date=${asOf}`,
  `/api/reports/profit-loss?${range}`,
  `/api/reports/net-profit-statement?${range}`,
  `/api/reports/closing-stock-summary?date=${asOf}&asOf=${asOf}`,
  `/api/reports/opening-stock-summary?date=${from}&year=${year}`,
  `/api/reports/aging?asOf=${asOf}`,
  "/api/accounts/all",
  "/api/accounts/payables",
  "/api/ledger-accounts",
  "/api/customers",
  "/api/suppliers",
  "/api/inventory",
  "/api/inventory/negative",
  `/api/daybook?date=${asOf}`,
  "/api/payroll/employees-with-balances",
  "/api/bank-accounts",
  "/api/dashboard-cash-accounts",
  "/api/dashboard-payable-accounts",
];

const BY_TYPE = {
  factory: [
    "/api/factory/customers",
    "/api/factory/suppliers/with-balances",
    "/api/factory/accounts/list",
    "/api/factory/workers/with-balances",
    `/api/factory/daybook?date=${asOf}`,
    "/api/factory/bale-stock-count",
    "/api/factory/raw-stock",
    "/api/factory/analytics/stock-summary",
    "/api/factory/cash-accounts",
    "/api/factory/transporter-accounts",
  ],
  retail: ["/api/pos/retail/customers", "/api/pos/retail/payment-accounts", "/api/pos/retail/stock-counts"],
  supplier_partner: ["/api/sp/stock", "/api/sp/report/stock", "/api/sp/report/profit", "/api/sp/report/payable"],
  properties: ["/api/properties/rental/units", "/api/properties/rental/payments"],
};

/** Response fields that describe when the response was produced, not its data. */
const VOLATILE_KEYS = new Set([
  "generatedAt",
  "capturedAt",
  "generated_at",
  "computedAt",
  "serverTime",
  "requestId",
  "cachedAt",
  "fetchedAt",
  "responseTimeMs",
  "durationMs",
]);

function canonical(value, sortArrays) {
  if (Array.isArray(value)) {
    const items = value.map((item) => canonical(item, sortArrays));
    if (!sortArrays) return items;
    return items
      .map((item) => [JSON.stringify(item), item])
      .sort((a, b) => (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0))
      .map(([, item]) => item);
  }
  if (value && typeof value === "object") {
    const out = {};
    for (const key of Object.keys(value).sort()) {
      if (VOLATILE_KEYS.has(key)) continue;
      out[key] = canonical(value[key], sortArrays);
    }
    return out;
  }
  return value;
}

const sha = (value) => createHash("sha256").update(JSON.stringify(value)).digest("hex");

function rowCount(body) {
  if (Array.isArray(body)) return body.length;
  if (body && typeof body === "object") {
    for (const key of ["rows", "items", "data", "accounts", "lines", "entries"]) {
      if (Array.isArray(body[key])) return body[key].length;
    }
  }
  return null;
}

async function login() {
  const r = await fetch(site + "/api/auth/login", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ username, password }),
  });
  assert.equal(r.status, 200, "login failed: " + r.status);
  const cookie = r.headers
    .getSetCookie()
    .map((c) => c.split(";")[0])
    .join("; ");
  const companies = await (await fetch(site + "/api/user/companies", { headers: { cookie } })).json();
  const csrf = await fetch(site + "/api/csrf-token", { headers: { cookie } });
  assert.equal(csrf.status, 200, "csrf-token failed: " + csrf.status);
  const { csrfToken } = await csrf.json();
  return { cookie, csrfToken, companies };
}

/**
 * One endpoint, read `repeats` times: the result of the first read, plus the
 * median wall time (`ms`, never compared) and whether a repeat read differed.
 */
async function capture(url, cookie, companyId) {
  const times = [];
  let first = null;
  let unstable = false;
  for (let attempt = 0; attempt < repeats; attempt += 1) {
    const started = performance.now();
    const response = await fetch(site + url, {
      headers: { cookie, accept: "application/json", "x-company-id": String(companyId) },
    });
    const text = await response.text();
    times.push(performance.now() - started);
    let body;
    try {
      body = JSON.parse(text);
    } catch {
      body = { nonJson: sha(text) };
    }
    const result = {
      status: response.status,
      rows: response.ok ? rowCount(body) : null,
      ordered: sha(canonical(body, false)),
      unordered: sha(canonical(body, true)),
    };
    if (!first) first = result;
    else if (result.status !== first.status || result.unordered !== first.unordered) unstable = true;
  }
  times.sort((a, b) => a - b);
  return { ...first, ms: Math.round(times[Math.floor(times.length / 2)]), ...(unstable ? { unstable } : {}) };
}

async function main() {
  const { cookie, csrfToken, companies } = await login();
  const snapshot = { site, asOf, from, capturedAt: new Date().toISOString(), companies: {} };
  for (const company of companies) {
    const set = await fetch(site + "/api/auth/set-company", {
      method: "POST",
      headers: { "content-type": "application/json", cookie, "x-csrf-token": csrfToken },
      body: JSON.stringify({ companyId: company.companyId }),
    });
    assert.equal(set.status, 200, `set-company ${company.companyId}: ${set.status}`);
    const endpoints = [...COMMON, ...(BY_TYPE[company.companyType] || [])];
    const results = {};
    for (const url of endpoints) results[url] = await capture(url, cookie, company.companyId);
    snapshot.companies[company.companyId] = { code: company.companyCode, companyType: company.companyType, results };
    const ok = Object.values(results).filter((r) => r.status === 200).length;
    console.log(`${company.companyCode} (${company.companyType}): ${ok}/${endpoints.length} endpoints returned 200`);
  }
  fs.writeFileSync(outFile, JSON.stringify(snapshot, null, 2));
  console.log("wrote", outFile);
}

function compare(beforeFile, afterFile) {
  const before = JSON.parse(fs.readFileSync(beforeFile, "utf8"));
  const after = JSON.parse(fs.readFileSync(afterFile, "utf8"));
  if (before.asOf !== after.asOf || before.from !== after.from) {
    console.error(`Date range differs (${before.from}..${before.asOf} vs ${after.from}..${after.asOf}); set ERP_EQUALITY_AS_OF.`);
    return 2;
  }
  const differences = [];
  const orderOnly = [];
  let checked = 0;
  for (const [companyId, company] of Object.entries(before.companies)) {
    const other = after.companies[companyId];
    if (!other) {
      differences.push(`${company.code}: missing from ${afterFile}`);
      continue;
    }
    for (const [url, result] of Object.entries(company.results)) {
      const next = other.results[url];
      checked += 1;
      if (!next) differences.push(`${company.code} ${url}: not captured after`);
      else if (result.status !== next.status) differences.push(`${company.code} ${url}: status ${result.status} -> ${next.status}`);
      else if (result.unordered !== next.unordered) differences.push(`${company.code} ${url}: content changed`);
      else if (result.ordered !== next.ordered) orderOnly.push(`${company.code} ${url}`);
    }
  }
  for (const [companyId, company] of Object.entries(before.companies)) {
    const other = after.companies[companyId];
    if (!other) continue;
    const total = (c) => Object.values(c.results).reduce((sum, r) => sum + (r.ms ?? 0), 0);
    if (total(company) || total(other)) console.log(`time ${company.code}: ${total(company)} ms -> ${total(other)} ms`);
  }
  for (const line of orderOnly) console.log("order only:", line);
  for (const line of differences) console.error("DIFFERENT:", line);
  console.log(`${checked} endpoint results compared, ${differences.length} different, ${orderOnly.length} order-only.`);
  return differences.length ? 1 : 0;
}

if (args[0] !== "--compare") {
  main().catch((error) => {
    console.error(error);
    process.exit(1);
  });
}
