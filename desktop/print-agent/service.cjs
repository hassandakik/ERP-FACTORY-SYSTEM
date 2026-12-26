// Loopback-only HTTP service between a paired ERP browser and the local printers.
const http = require("node:http");
const { URL } = require("node:url");
const { MM, fail, validatePages } = require("./labels.cjs");
const { createJobs, openState } = require("./jobs.cjs");
const { createPairingCode, createSetupActions, random, setupHtml } = require("./setupPage.cjs");
const { createErpApi } = require("./erpApi.cjs");
const VERSION = "1.0.3";
const ORIGINS = [
  "https://hmdinternationalgroup.com",
  "https://www.hmdinternationalgroup.com",
  "https://erp-pos-system-copy.onrender.com",
];
const BASE_HEADERS = Object.freeze({
  "Cache-Control": "no-store",
  "X-Content-Type-Options": "nosniff",
  "X-Frame-Options": "DENY",
  "Referrer-Policy": "no-referrer",
});

const corsHeaders = (origin) => ({
  "Access-Control-Allow-Origin": origin,
  Vary: "Origin",
  "Access-Control-Allow-Headers": "Authorization, Content-Type",
  "Access-Control-Allow-Methods": "GET, POST, PUT, OPTIONS",
});

async function readJson(req, limit = 65536) {
  if (!String(req.headers["content-type"] || "").startsWith("application/json")) throw fail(415, "JSON required.");
  let size = 0;
  const chunks = [];
  for await (const chunk of req) {
    size += chunk.length;
    if (size > limit) throw fail(413, "Request too large.");
    chunks.push(chunk);
  }
  try {
    return JSON.parse(Buffer.concat(chunks).toString("utf8"));
  } catch {
    throw fail(400, "Invalid JSON.");
  }
}

function sendSetupPage(res, nonce) {
  res.writeHead(200, {
    ...BASE_HEADERS,
    "Content-Type": "text/html; charset=utf-8",
    "Content-Security-Policy":
      "default-src 'none'; style-src 'unsafe-inline'; script-src 'nonce-" +
      nonce +
      "'; connect-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'",
  });
  res.end(setupHtml(nonce, VERSION));
}

function sendJson(res, status, data, corsOrigin) {
  if (res.headersSent) return;
  res.writeHead(status, {
    ...BASE_HEADERS,
    ...(corsOrigin ? corsHeaders(corsOrigin) : {}),
    "Content-Type": "application/json",
  });
  res.end(JSON.stringify(data));
}

function createService({ file, backend, port = 17843, dev = false, now = Date.now }) {
  const { state, save } = openState(file);
  const jobs = createJobs({ state, save, backend, now });
  const pairing = createPairingCode(now);
  const setupActions = createSetupActions({ state, save, backend, jobs, pairing });
  const erpApi = createErpApi({ state, save, backend, jobs, pairing, version: VERSION });
  const csrf = random();
  const allowed = (origin) =>
    ORIGINS.includes(origin) || (dev && /^http:\/\/(localhost|127\.0\.0\.1):\d+$/.test(origin || ""));
  const host = () => "127.0.0.1:" + server.address().port;

  async function runSetupAction(req) {
    if (req.headers.origin !== "http://" + host()) throw fail(403, "Local setup only.");
    const data = await readJson(req);
    if (data.csrf !== csrf) throw fail(403, "Invalid setup session.");
    if (typeof data.action !== "string" || !Object.hasOwn(setupActions, data.action))
      throw fail(400, "Unknown action.");
    return setupActions[data.action](data);
  }

  async function answer(req) {
    const route = new URL(req.url, "http://" + host()).pathname;
    if (route === "/setup" && req.method === "POST") return { status: 200, data: await runSetupAction(req) };
    if (!allowed(req.headers.origin)) throw fail(403, "ERP origin not allowed.");
    if (req.method === "OPTIONS") return { status: 204, data: {} };
    return { status: 200, data: await erpApi(req, route, (limit) => readJson(req, limit)) };
  }

  const server = http.createServer(async (req, res) => {
    const { origin } = req.headers;
    const reply = ({ status, data }) => sendJson(res, status, data, allowed(origin) && origin);
    try {
      if (req.headers.host !== host()) throw fail(403, "Invalid host.");
      if (req.method === "GET" && new URL(req.url, "http://" + host()).pathname === "/setup") return sendSetupPage(res, csrf);
      reply(await answer(req));
    } catch (e) {
      const message = e.status ? e.message : "Print agent could not complete the request.";
      reply({ status: e.status || 500, data: { message } });
    }
  });
  server.requestTimeout = 120000;
  server.headersTimeout = 10000;
  server.maxHeadersCount = 32;
  return {
    server,
    isIdle: jobs.isIdle,
    beginUpdate: jobs.beginUpdate,
    cancelUpdate: jobs.cancelUpdate,
    listen: () =>
      new Promise((resolve, reject) => {
        server.once("error", reject);
        server.listen(port, "127.0.0.1", () => resolve(server.address().port));
      }),
    close: () => new Promise((resolve) => server.close(resolve)),
  };
}
module.exports = { createService, validatePages, MM, ORIGINS, VERSION };
