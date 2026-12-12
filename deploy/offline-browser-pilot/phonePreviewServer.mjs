import { createHmac, randomBytes, scrypt as scryptCallback, timingSafeEqual } from "node:crypto";
import { createServer } from "node:http";
import { createServer as createSecureServer } from "node:https";
import { readFile, stat } from "node:fs/promises";
import { extname, join, resolve, sep } from "node:path";
import { promisify } from "node:util";

const scrypt = promisify(scryptCallback);
const COOKIE_NAME = "__Host-offline_phone_preview";
const PREVIEW_VERSION = "offline-phone-preview-v1";
const COMPANIES = [
  { companyId: 7, companyCode: "ZM", companyName: "Synthetic Zambia", companyActive: true, companyType: "erp", role: "Developer" },
  { companyId: 8, companyCode: "BETA", companyName: "Synthetic Beta", companyActive: true, companyType: "erp", role: "Developer" },
];
const CONTENT_TYPES = {
  ".css": "text/css; charset=utf-8",
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".png": "image/png",
  ".svg": "image/svg+xml",
};

function encode(value) { return Buffer.from(value).toString("base64url"); }
function decode(value) { return Buffer.from(value, "base64url"); }

export async function hashAccessPassword(password, salt = randomBytes(16)) {
  if (typeof password !== "string" || password.length < 16) throw new Error("OFFLINE_PHONE_PREVIEW_PASSWORD_TOO_SHORT");
  const derived = await scrypt(password, salt, 32);
  return `scrypt$${encode(salt)}$${encode(derived)}`;
}

export function validatePhonePreviewEnvironment(environment) {
  const invalid = (reason) => { throw new Error(`OFFLINE_PHONE_PREVIEW_CONFIG_INVALID:${reason}`); };
  for (const key of ["DATABASE_URL", "PGHOST", "PGDATABASE", "PGUSER", "PGPASSWORD"]) {
    if (environment[key]) invalid("database_configuration_present");
  }
  if (environment.OFFLINE_PILOT_ISOLATED !== "1") invalid("isolated_mode_required");
  if (environment.VITE_OFFLINE_PAGE_READS_ENABLED !== "1" || environment.OFFLINE_BROWSER_PAGE_READS_ENABLED !== "1") invalid("read_only_offline_flags_required");
  if (environment.VITE_OFFLINE_MODE_ENABLED === "1" || environment.OFFLINE_BROWSER_POS_CASH_ENABLED === "1" || environment.VITE_OFFLINE_POS_CASH_ENABLED !== "0" || environment.OFFLINE_BROWSER_SYNC_ENABLED !== "0" || environment.ENABLE_SCHEDULERS !== "false") invalid("write_capable_mode_enabled");
  const accessHash = String(environment.OFFLINE_PILOT_ACCESS_HASH || "");
  const cookieSecret = String(environment.OFFLINE_PILOT_COOKIE_SECRET || "");
  if (!/^scrypt\$[A-Za-z0-9_-]+\$[A-Za-z0-9_-]+$/.test(accessHash) || cookieSecret.length < 32) invalid("gate_secret_invalid");
  const port = Number(environment.PORT || 5000);
  const sessionTtlMs = Number(environment.OFFLINE_PILOT_SESSION_TTL_MS || 900_000);
  if (!Number.isSafeInteger(port) || port < 1 || port > 65535) invalid("port_invalid");
  if (!Number.isSafeInteger(sessionTtlMs) || sessionTtlMs < 60_000 || sessionTtlMs > 1_800_000) invalid("session_ttl_invalid");
  return { accessHash, cookieSecret, port, sessionTtlMs };
}

async function passwordMatches(candidate, encodedHash) {
  const [scheme, saltText, digestText] = String(encodedHash).split("$");
  if (scheme !== "scrypt" || !saltText || !digestText) return false;
  try {
    const expected = decode(digestText);
    const actual = await scrypt(String(candidate), decode(saltText), expected.length);
    return expected.length === actual.length && timingSafeEqual(expected, actual);
  } catch {
    return false;
  }
}

function signCookie(value, secret) { return createHmac("sha256", secret).update(value).digest("base64url"); }

async function readBody(request, maximum = 4096) {
  let body = "";
  for await (const chunk of request) {
    body += chunk;
    if (Buffer.byteLength(body) > maximum) throw new Error("BODY_TOO_LARGE");
  }
  return body;
}

function sendJson(response, status, value, headers = {}) {
  response.writeHead(status, { "Cache-Control": "no-store", "Content-Type": "application/json; charset=utf-8", ...headers });
  response.end(JSON.stringify(value));
}

function accessPage(response, status = 200) {
  response.writeHead(status, {
    "Cache-Control": "no-store",
    "Content-Security-Policy": "default-src 'none'; form-action 'self'; style-src 'unsafe-inline'; base-uri 'none'; frame-ancestors 'none'",
    "Content-Type": "text/html; charset=utf-8",
  });
  response.end(`<!doctype html><meta name="viewport" content="width=device-width,initial-scale=1"><title>Offline phone preview</title><style>body{font:16px system-ui;max-width:28rem;margin:4rem auto;padding:1rem}input,button{font:inherit;width:100%;padding:.8rem;margin-top:.8rem}</style><h1>Private synthetic preview</h1><p>This isolated preview contains synthetic data only.</p><form method="post" action="/pilot-access"><label>Preview password<input name="password" type="password" autocomplete="current-password" required></label><button type="submit">Open preview</button></form>`);
}

function inventoryCapture(companyId, generation, pageSize) {
  const prefix = companyId === 7 ? "ALPHA" : "BETA";
  const locationId = companyId * 10 + 1;
  const revision = `phone-preview-company-${companyId}-generation-${generation}`;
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
    basisVersion: "offline-inventory-pages-v1", companyId, capturedAt: new Date().toISOString(), revision, complete: true,
    filters: { locationId: null, stockGroupId: null, search: null, pageSize }, total: rows.length,
    pages: [
      { page: 1, pageSize, total: rows.length, totalPages: 2, revision, data: rows.slice(0, pageSize) },
      { page: 2, pageSize, total: rows.length, totalPages: 2, revision, data: rows.slice(pageSize) },
    ],
  };
}

export function createPhonePreviewServer({ publicRoot, accessHash, cookieSecret, now = Date.now, sessionTtlMs = 15 * 60_000, tls = null }) {
  if (!publicRoot || !accessHash || typeof cookieSecret !== "string" || cookieSecret.length < 32) throw new Error("OFFLINE_PHONE_PREVIEW_CONFIG_INVALID");
  const root = resolve(publicRoot);
  const sessions = new Map();

  function readSession(request) {
    const rawCookie = String(request.headers.cookie || "").split(";").map((part) => part.trim()).find((part) => part.startsWith(`${COOKIE_NAME}=`));
    const token = rawCookie?.slice(COOKIE_NAME.length + 1) || "";
    const [sessionId, expiresText, signature] = token.split(".");
    const expiresAt = Number(expiresText);
    if (!sessionId || !Number.isSafeInteger(expiresAt) || !signature || expiresAt <= now()) return null;
    const unsigned = `${sessionId}.${expiresText}`;
    const expected = signCookie(unsigned, cookieSecret);
    const provided = Buffer.from(signature);
    if (provided.length !== expected.length || !timingSafeEqual(provided, Buffer.from(expected))) return null;
    const session = sessions.get(sessionId);
    if (!session || session.expiresAt !== expiresAt || session.expiresAt <= now()) return null;
    return session;
  }

  const handler = async (request, response) => {
    const url = new URL(request.url || "/", "https://preview.invalid");
    const method = request.method || "GET";

    if (url.pathname === "/api/health/ready" && method === "GET") return sendJson(response, 200, { ready: true, synthetic: true, version: PREVIEW_VERSION });
    if (url.pathname === "/pilot-access" && method === "GET") return accessPage(response);
    if (url.pathname === "/pilot-access" && method === "POST") {
      let candidate = "";
      try { candidate = new URLSearchParams(await readBody(request)).get("password") || ""; }
      catch { return accessPage(response, 400); }
      if (!(await passwordMatches(candidate, accessHash))) return accessPage(response, 401);
      const sessionId = randomBytes(24).toString("base64url");
      const expiresAt = now() + sessionTtlMs;
      sessions.set(sessionId, { expiresAt, activeCompanyId: 7, inventoryGenerations: new Map(), preparedSentinels: new Map() });
      const unsigned = `${sessionId}.${expiresAt}`;
      const cookie = `${COOKIE_NAME}=${unsigned}.${signCookie(unsigned, cookieSecret)}; Max-Age=${Math.max(1, Math.floor(sessionTtlMs / 1000))}; Path=/; Secure; HttpOnly; SameSite=Strict`;
      response.writeHead(303, { "Cache-Control": "no-store", Location: "/inventory", "Set-Cookie": cookie });
      return response.end();
    }

    const session = readSession(request);
    if (!session) {
      if (url.pathname.startsWith("/api/")) return sendJson(response, 401, { error: "preview_access_required" });
      response.writeHead(303, { "Cache-Control": "no-store", Location: "/pilot-access" });
      return response.end();
    }

    if (method !== "GET" && method !== "HEAD") {
      if (url.pathname === "/api/auth/set-company" && method === "POST") {
        let companyId;
        try { companyId = Number(JSON.parse(await readBody(request)).companyId); }
        catch { return sendJson(response, 400, { error: "invalid_body" }); }
        if (!COMPANIES.some((company) => company.companyId === companyId)) return sendJson(response, 403, { error: "company_not_assigned" });
        session.activeCompanyId = companyId;
        return sendJson(response, 200, { companyId, companyRevision: `phone-preview-${companyId}` });
      }
      return sendJson(response, 405, { error: "preview_is_read_only" }, { Allow: "GET, HEAD" });
    }

    const companyId = session.activeCompanyId;
    const scopeHeaders = { "X-ERP-Offline-Core-Scope": `${companyId}:synthetic-phone-user`, "X-ERP-Offline-Read-Scope": `${companyId}:synthetic-phone-user` };
    if (url.pathname === "/api/auth/me") return sendJson(response, 200, { id: "synthetic-phone-user", username: "synthetic-phone", role: "Developer", active: true });
    if (url.pathname === "/api/auth/session-company") return sendJson(response, 200, { companyId, companyRevision: `phone-preview-${companyId}` });
    if (url.pathname === "/api/user/companies") return sendJson(response, 200, COMPANIES);
    if (url.pathname === "/api/phone-preview/version") {
      return sendJson(response, 200, {
        version: PREVIEW_VERSION,
        syntheticOnly: true,
        preparedSentinels: [...session.preparedSentinels.entries()]
          .sort(([left], [right]) => left - right)
          .map(([capturedCompanyId, sentinel]) => ({ companyId: capturedCompanyId, sentinel })),
      });
    }
    if (url.pathname === "/api/offline-reports/inventory-pages") {
      const pageSize = Number(url.searchParams.get("pageSize") || 100);
      if (!Number.isSafeInteger(pageSize) || pageSize < 1 || pageSize > 100) return sendJson(response, 400, { error: "unsupported_page_size" });
      const generation = (session.inventoryGenerations.get(companyId) || 0) + 1;
      session.inventoryGenerations.set(companyId, generation);
      session.preparedSentinels.set(companyId, `${companyId === 7 ? "ALPHA" : "BETA"}-G${generation}-PAGE-2`);
      return sendJson(response, 200, inventoryCapture(companyId, generation, pageSize), scopeHeaders);
    }
    if (url.pathname === "/api/offline-reports/net-position-summary") {
      const prefix = companyId === 7 ? "ALPHA" : "BETA";
      const forUsTotal = companyId * 1000 + 100;
      const onUsTotal = 93;
      return sendJson(response, 200, { basisVersion: "net-position-canonical-v3-3868", companyId, currency: "USD", asOf: url.searchParams.get("toDate") || "2026-12-11", forUsTotal, onUsTotal, netPosition: forUsTotal - onUsTotal, netPositionLabel: `${prefix} canonical 3868`, capturedAt: new Date().toISOString() }, scopeHeaders);
    }
    if (url.pathname.startsWith("/api/")) {
      const value = url.pathname === "/api/company-settings" ? {} : url.pathname === "/api/my-erp-pages" ? { pageKeys: [], fullAccess: true, hiddenErpCostFields: [] } : [];
      return sendJson(response, 200, value, scopeHeaders);
    }

    let file = resolve(root, `.${url.pathname}`);
    if (file !== root && !file.startsWith(`${root}${sep}`)) return sendJson(response, 404, { error: "not_found" });
    try { if ((await stat(file)).isDirectory()) file = join(file, "index.html"); }
    catch { file = join(root, "index.html"); }
    try {
      const body = await readFile(file);
      response.writeHead(200, { "Cache-Control": url.pathname.startsWith("/assets/") ? "public, max-age=31536000, immutable" : "no-store", "Content-Type": CONTENT_TYPES[extname(file)] || "application/octet-stream" });
      return response.end(method === "HEAD" ? undefined : body);
    } catch {
      return sendJson(response, 404, { error: "not_found" });
    }
  };
  return tls ? createSecureServer(tls, handler) : createServer(handler);
}
