/**
 * Server entry point: composes middleware, routes, static serving, and the
 * startup sequence. Individual concerns live in focused modules:
 *   - server/startup/sessionMiddleware.ts   session config + PG store
 *   - server/startup/startupDataOperations / approved repairs  boot-time DML
 *   (The schema is owned by migrations/; startupPreload verifies it read-only.)
 *   - server/startup/postStartupJobs.ts     post-listen background jobs
 *   - server/startup/staticServing.ts       production SPA serving
 *   - server/startup/listenWithRetry.ts     listen + graceful shutdown
 *   - server/middleware/…                   capacitorCors, httpConventions,
 *                                           errorHandler
 *   - server/security/csrfProtection.ts     CSRF token + enforcement
 */
import path from "node:path";
import express from "express";
import { mountPrintAgentDownloads } from "./startup/printAgentDownloads";
import { createHttpApp } from "./httpApp";
import { registerFactoryEdgeBoundary } from "./edge/edgeBoundary";
import { applyPcLocalModeEnvironment, pcLocalReadOnly } from "./offline/pcLocal/localReadOnlyGuard";
import { mountPcLocalMode } from "./offline/pcLocal/mountPcLocalMode";
import { readFactoryEdgeConfiguration, shouldStartEdgeBackgroundJobs } from "./edge/edgeRuntimePolicy.mjs";
import compression from "compression";
import { importMapScriptSources } from "./security/importMapScriptSource";
import { securityHeadersMiddleware } from "./security/securityHeaders";
import { UPLOADED_FILE_DOWNLOAD_PATHS, uploadedFileResponseGuard } from "./security/uploadedFileResponse";
import { registerRoutes } from "./routes";
import { markStartupMigrationsComplete } from "./startupMigrationReport";
import { registerDbHealthRoute } from "./health/dbHealthRoute";
import { blockErpTesterSettings, blockViewOnlyWrites, blockUnverifiedCreateOnlyWrites } from "./auth";
import { permissionResponseObserver } from "./middleware/permissionResponseObserver";
import { registerWebSocketHttpFallback, setupWS } from "./wsServer";
import { pool } from "./db";
import { startCompanyFxRateCacheRelay } from "./services/accounting/invalidateCompanyFxRateCaches";
import { getGlobalForceRefreshTarget, readGlobalForceRefreshToken } from "./services/globalForceRefresh";
import { requestLogger } from "./middleware/requestLogger";
import { serverErrorRedaction } from "./middleware/serverErrorRedaction";
import { bandwidthDebugMiddleware } from "./middleware/bandwidthDebug";
import { apiRateLimit } from "./middleware/apiRateLimit";
import { logger } from "./lib/logger";
import { getErrorMessage } from "./lib/httpHandlers";
import { originGuard } from "./security/originGuard";
import { registerCspReportRoute } from "./security/contentSecurityPolicy";
import { registerCsrfProtection } from "./security/csrfProtection";
import { registerErrorHandler } from "./middleware/errorHandler";
import { capacitorCors } from "./middleware/capacitorCors";
import { buildVersionHeader, apiNoCache, slowRequestLogger } from "./middleware/httpConventions";
import { buildSessionMiddleware } from "./startup/sessionMiddleware";
import { mountAiConnector } from "./startup/mountAiConnector";
import { timedSessionMiddleware } from "./middleware/serverTiming";
import { runPostStartupJobs } from "./startup/postStartupJobs";
import { serveProductionClient, serveProductionStaticAssets } from "./startup/staticServing";
import { listenWithRetry } from "./startup/listenWithRetry";
import { logRetailSackActivation } from "./startup/logRetailSackActivation";
import { registerProcessErrorHandlers } from "./startup/registerProcessErrorHandlers";
import { startStockTransferOrderWaWorkers } from "./startup/stockTransferOrderWaWorkers";
import { prepareDatabase } from "./startup/prepareDatabase";
import { startSchedulersIfEnabled } from "./startSchedulersIfEnabled";
import { prepareServerListen } from "./prepareServerListen";
import { runBootDataOperations } from "./runBootDataOperations";
import { runBootHistoricalReconciliation } from "./runBootHistoricalReconciliation";

registerProcessErrorHandlers();
// A PC's local read-only copy (desktop app only) runs no background jobs.
applyPcLocalModeEnvironment();

// and causes the browser to think the app was updated, triggering false reload prompts.
const BUILD_VERSION = process.env.BUILD_VERSION || process.env.RENDER_GIT_COMMIT?.substring(0, 8) || "dev";

// The frontend polls /api/boot and reloads when this changes, which recovers
// stale Vite chunks in Replit's dev environment (where HMR WebSocket can't connect).
const SERVER_BOOT_ID = Math.random().toString(36).slice(2);

// Online Retail sack operation activation, as loaded by this process (on/off only).
logRetailSackActivation();

const app = createHttpApp();

// Compress text-based HTTP responses (gzip/deflate) — reduces bandwidth by 60-80%.
// Binary/already-compressed types (xlsx, zip, pdf, images) are excluded because:
//   1. They are already compressed internally (xlsx = ZIP) so gzip yields minimal savings.
//   2. Routes set Content-Length to the uncompressed buffer size; if compression then
//      shrinks the body, the browser sees a length mismatch and discards the download (0 B).
const SKIP_COMPRESSION_RE = /spreadsheet|zip|pdf|octet-stream|image\//i;
app.use(
  compression({
    filter: (req, res) => {
      const type = String(res.getHeader("Content-Type") ?? "");
      if (SKIP_COMPRESSION_RE.test(type)) return false;
      return compression.filter(req, res);
    },
  })
);

// Security headers (Content-Security-Policy, X-Frame-Options, X-Content-Type-Options,
// HSTS, Referrer-Policy, etc.), mounted ahead of every route. The CSP is the one
// enforced policy built in server/security/securityHeaders.ts; violations are
// collected at /api/csp-report.
app.use(
  securityHeadersMiddleware(
    process.env.NODE_ENV,
    importMapScriptSources(path.resolve(import.meta.dirname, "public", "index.html"))
  )
);
// User-uploaded files may only render inline as raster images or PDF; anything
// else is forced to a sandboxed download (server/security/uploadedFileResponse.ts).
app.use(UPLOADED_FILE_DOWNLOAD_PATHS, uploadedFileResponseGuard);
// The AI connector reads its own request bodies, so it comes before the parsers.
const sessionMiddleware = mountAiConnector(app, buildSessionMiddleware());

// General API body limit is 2 MB. Upload routes specify their own higher limit via multer.
app.use(
  express.json({
    limit: "2mb",
    verify: (req, _res, buf) => {
      req.rawBody = buf;
    },
  })
);
app.use(express.urlencoded({ extended: false, limit: "2mb" }));
// /uploads is NOT served publicly — file access goes through authenticated endpoints.

// Trust proxy for HTTPS termination
// This is required for both Replit (development) and Render (production)
// as both run behind reverse proxies
app.set("trust proxy", 1);

// ── Capacitor / Mobile CORS ─────────────────────────────────────────────────
app.use(capacitorCors);

// Disable ETag generation globally so Express never sends ETags for API responses.
// ETags cause 304 "Not Modified" responses which prevent balance/data from refreshing.
app.set("etag", false);

// X-Build-Version on every response (static files included), so the frontend
// can detect server updates.
app.use(buildVersionHeader(BUILD_VERSION));

// Built client files are served before the session middleware: asset requests
// carry the session cookie but must not read or touch the session row.
mountPrintAgentDownloads(app);
if (app.get("env") !== "development") serveProductionStaticAssets(app);
app.use(timedSessionMiddleware(sessionMiddleware));

// Read-only LAN edge safety boundary + same-origin server identity endpoint.
// Cloud stays unchanged; edge requests never silently proxy to cloud.
registerFactoryEdgeBoundary(app);

// A PC's local copy (OFFLINE_PC_LOCAL_MODE, desktop app only) records or refuses writes.
mountPcLocalMode(app);

// Permission monitoring: classify refused API responses (403s and
// cross-company refusals) into permission signals after they are sent. Reads
// only the response status and error code; never bodies or headers.
app.use(permissionResponseObserver);

// Globally block all mutation requests (POST/PUT/PATCH/DELETE) for View Only role.
// Must run after session middleware so req.session.currentRole is populated.
app.use(blockViewOnlyWrites);
app.use(blockUnverifiedCreateOnlyWrites);
app.use(blockErpTesterSettings);

// Structured HTTP request logger — fires on res.finish, never logs secrets
app.use(requestLogger);
// Production 500 answers carry a generic message and the request id, never the internal error text.
app.use(serverErrorRedaction());

// Bandwidth debug logging — only active when BANDWIDTH_DEBUG=true.
// Logs any response ≥ 500 KB: method, path, status, size, duration.
// Never logs body content, cookies, auth headers, or sensitive data.
app.use(bandwidthDebugMiddleware);

// Disable HTTP-level caching for all API routes (see middleware/httpConventions.ts)
app.use(apiNoCache);

// Slow API request logging — never logs response bodies (see middleware/httpConventions.ts)
app.use(slowRequestLogger);

// Global API rate limit — per-user buckets for signed-in callers, per-IP for
// anonymous ones. Placed after the request loggers (so 429s are still logged)
// and before the origin/CSRF guards (so floods are rejected first).
app.use(apiRateLimit);

// ── Phase D: Origin / Referer guard (CSRF defense layer 1) ─────────────────
// Implementation lives in server/security/originGuard.ts.
app.use(originGuard);

// ── Phase E: CSRF synchroniser-token middleware (ENFORCING by default) ─────
// Generates a per-session CSRF token, exposes it via GET /api/csrf-token, and
// inspects state-changing requests for a matching X-CSRF-Token header.
// Implementation lives in server/security/csrfProtection.ts.
registerCsrfProtection(app);

// CSP violation reports: browser telemetry, best-effort, throttled inside the
// handler. Registered here (after body parsing) so reports are accepted even
// though browsers cannot attach CSRF tokens to them.
registerCspReportRoute(app);

// Flag used by /api/health/db to signal readiness to Render's health check.
// The schema was already verified read-only before this module loaded
// (server/startupPreload.mjs); this flips once the boot-time data operations
// below have finished. Render holds traffic on the old instance until then.
let startupDataReady = false;

void (async () => {
  registerDbHealthRoute(app, () => startupDataReady);

  // Build info endpoint for frontend version checking (must be before registerRoutes)
  app.get("/api/build-info", async (req, res) => {
    // The login page and unauthenticated tabs may check build metadata, but
    // must never receive or compare a logged-in user's refresh signal.
    if (!req.session?.userId) {
      res.json({ version: BUILD_VERSION });
      return;
    }
    try {
      // The server selects the signal using the authenticated session's
      // effective role. Never trust a client-provided role for this decision.
      const target = getGlobalForceRefreshTarget(req.session.currentRole);
      const forceRefreshToken = await readGlobalForceRefreshToken(target);
      res.json({ version: BUILD_VERSION, forceRefreshToken, refreshAudience: target });
    } catch (error) {
      logger.warn("[GlobalForceRefresh] Build info token unavailable", { error });
      // Keep normal build update detection working during a transient DB issue.
      // Omitting the token makes the client ignore this failed check.
      res.json({ version: BUILD_VERSION });
    }
  });

  // Boot ID endpoint — returns a random ID generated once per server process start.
  // The frontend polls this in dev mode and reloads when it changes, recovering
  // stale Vite chunks after a server restart (Replit's HMR WS can't connect).
  app.get("/api/boot", (_req, res) => {
    res.json({ bootId: SERVER_BOOT_ID });
  });

  const server = await registerRoutes(app);
  // Keep connections alive longer than Render's 60-second proxy idle timeout.
  // Without this, Express closes sockets at 5 s (Node default), causing the
  // proxy to send a request on a dead connection → socket hang-up retries.
  server.keepAliveTimeout = 65_000;
  server.headersTimeout = 66_000;
  // Broadcasts reach the sockets of every instance through LISTEN/NOTIFY.
  setupWS(server, sessionMiddleware, { relayPool: pool });
  // Explicit cache clears (a company rate save) reach every instance too (audit 4.8).
  startCompanyFxRateCacheRelay(pool);
  // Valid websocket upgrades are handled by the upgrade path. Plain HTTP GET
  // requests to /ws should fail explicitly instead of falling through to the SPA.
  registerWebSocketHttpFallback(app);
  startSchedulersIfEnabled();

  registerErrorHandler(app);

  // importantly only setup vite in development and after
  // setting up all the other routes so the catch-all route
  // doesn't interfere with the other routes
  if (app.get("env") === "development") {
    // Vite pulls a large development-only dependency graph. Keep it out of
    // production startup/module residency entirely and load it only when the
    // development server actually needs it.
    const { setupVite } = await import("./vite");
    await setupVite(app, server);
  } else {
    serveProductionClient(app);
  }

  const listenPreparation = prepareServerListen();
  const { port } = listenPreparation;

  // ── Startup sequence: warmup → boot data operations → listen ─────────────
  // No schema work happens here. migrations/ owns the schema; the preload gate
  // already refused to start unless the database is at exactly this release's
  // migration level. The steps below only read and write business data, and
  // run to completion BEFORE the port opens so a failure keeps the previous
  // deployment serving.
  prepareDatabase()
    .then(async () => {
      // A PC's local copy must stay byte-for-byte the cloud's: no boot repair,
      // baseline or provisioning writer runs there (the cloud already ran them
      // and their results arrive through the change feed).
      if (pcLocalReadOnly()) {
        logger.info("[startup] PC local copy: boot data operations skipped");
        startupDataReady = true;
        markStartupMigrationsComplete();
        return;
      }
      await runBootDataOperations();
      await runBootHistoricalReconciliation();
      startupDataReady = true;
      markStartupMigrationsComplete();
    })
    .then(() => {
      listenWithRetry(server, port, () => {
        if (!pcLocalReadOnly() && shouldStartEdgeBackgroundJobs(readFactoryEdgeConfiguration())) {
          runPostStartupJobs();
          startStockTransferOrderWaWorkers();
        } else {
          logger.info("[FactoryEdge] Background startup jobs disabled by LAN mode or cloud writer fence");
        }
      });
    })
    .catch((err: unknown) => {
      logger.error("Fatal startup error:", { error: getErrorMessage(err) ?? err });
      process.exit(1);
    });
})();
