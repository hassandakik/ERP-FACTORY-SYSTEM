/**
 * The local HTTP server for scripts/verify-offline-normal-route-browser.mjs: it
 * serves the built client from dist/public, the seed module and the synthetic
 * identity endpoints, and (for the Prepare UI run) the prepared fixtures.
 */
import { createServer } from "node:http";
import { readFile, stat } from "node:fs/promises";
import { extname, join, resolve } from "node:path";
import { respondWithPreparedFixture } from "./offline-browser-prepared-fixtures.mjs";

/** Returns the (not yet listening) server and the live preparation request counters. */
export function createOfflineFixtureServer({ publicRoot, seedJs, verifyPrepareUi }) {
  const types = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".json": "application/json", ".svg": "image/svg+xml", ".png": "image/png", ".jpg": "image/jpeg" };
  const counters = {
    prepareGeneration: 0,
    daybookPrepareRequests: 0,
    inventoryPrepareRequests: 0,
    stockItemsPrepareRequests: 0,
    salesDetailPrepareRequests: 0,
    singleCapturePrepareRequests: 0,
  };
  const server = createServer(async (request, response) => {
    const url = new URL(request.url || "/", "http://localhost");
    if (url.pathname === "/seed.mjs") {
      response.writeHead(200, { "Content-Type": "text/javascript", "Cache-Control": "no-store" });
      return response.end(seedJs);
    }
    if (url.pathname === "/api/auth/me") {
      response.writeHead(200, { "Content-Type": "application/json" });
      return response.end(JSON.stringify({ id: "synthetic-user", username: "synthetic", role: "Developer", active: true }));
    }
    if (url.pathname === "/api/auth/session-company") {
      response.writeHead(200, { "Content-Type": "application/json" });
      return response.end(JSON.stringify({ companyId: 7 }));
    }
    if (url.pathname === "/api/user/companies") {
      response.writeHead(200, { "Content-Type": "application/json" });
      return response.end(JSON.stringify([{ companyId: 7, companyName: "Synthetic Company", companyActive: true, companyType: "erp" }]));
    }
    if (verifyPrepareUi && url.pathname.startsWith("/api/")) return respondWithPreparedFixture(request, response, url, counters);
    if (url.pathname.startsWith("/api/")) {
      response.writeHead(404, { "Content-Type": "application/json" });
      return response.end("{}");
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
      response.end(body);
    } catch {
      response.writeHead(404).end();
    }
  });
  return { server, counters };
}
