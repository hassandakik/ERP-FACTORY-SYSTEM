/**
 * HTTP request logging and lightweight internal monitoring middleware.
 * Logs failures, slow requests, client disconnects and an optional sample of successful requests.
 * Never logs request/response bodies, credentials, cookies or auth headers.
 */
import { randomUUID } from "crypto";
import type { Request, Response, NextFunction } from "express";
import { handlePerformanceDashboard, recordPerformanceSample } from "../lib/performanceDashboard";
import {
  bindRequestDatabaseBreakdown,
  runWithRequestPerformanceContext,
  setRequestRoute,
} from "../lib/requestPerformanceContext";
import { installServerTimingHeader, serverTimingEnabled } from "./serverTiming";
import {
  normaliseRouteTemplate,
  runWithTraceContext,
  updateTraceContext,
  type TraceContext,
} from "../lib/traceContext";
import { writeSuccessfulActivityAudit } from "./activityAudit";
import { handleClientObservability } from "./clientObservability";
import {
  metrics,
  normaliseRequestId,
  recordDuration,
  isMonitoringRole,
  isExpectedLongLivedStream,
  getRequestMetricsSnapshot,
} from "./requestLoggerHelpers";
import {
  describeRequestOutcome,
  logClientAbort,
  logCompletedRequest,
  recordServerErrorEvent,
  type RequestCompletionKind,
  type RequestOutcome,
} from "./requestOutcome";

/** requestLogger assigns the id it logs and returns as X-Request-Id. */
interface RequestWithId extends Request {
  requestId?: string;
}
export { resetRequestMetricsForTests, getRequestMetricsSnapshot } from "./requestLoggerHelpers";

export function requestLogger(req: Request, res: Response, next: NextFunction): void {
  const start = Date.now();
  const requestId = normaliseRequestId(req.headers["x-request-id"]) || randomUUID();
  const traceContext = initialTraceContext(req, requestId);

  const taggedRequest: RequestWithId = req;
  taggedRequest.requestId = requestId;
  res.setHeader("X-Request-Id", requestId);
  const tracking = trackResponse(res);

  runWithTraceContext(traceContext, () =>
    runWithRequestPerformanceContext(() => {
      setRequestRoute(`${req.method} ${normaliseRouteTemplate(req.path)}`);
      if (handleBuiltInEndpoint(req, res, requestId)) return;

      if (req.path.startsWith("/api/")) {
        metrics.total += 1;
        metrics.active += 1;
        if (serverTimingEnabled()) installServerTimingHeader(res, bindRequestDatabaseBreakdown(), performance.now());
      }

      let finalized = false;
      const finalizeRequest = (completionKind: RequestCompletionKind) => {
        if (finalized || !req.path.startsWith("/api/")) return;
        finalized = true;

        metrics.active = Math.max(0, metrics.active - 1);
        if (completionKind === "stream_closed") {
          metrics.streamClosed += 1;
          return;
        }

        const outcome = describeRequestOutcome({
          req,
          res,
          start,
          requestId,
          responseBytes: tracking.responseBytes,
          completionKind,
        });
        recordRequestMetrics(req, outcome, completionKind);
        if (outcome.aborted) {
          logClientAbort(outcome, res);
          return;
        }
        if (outcome.statusCode >= 500) {
          recordServerErrorEvent(outcome);
          return;
        }
        logCompletedRequest(outcome);
      };

      res.on("finish", () => finalizeRequest("finished"));
      res.on("close", () => {
        if (res.writableFinished) return;
        finalizeRequest(
          tracking.serverDestroyError
            ? "server_destroyed"
            : isExpectedLongLivedStream(req, res)
              ? "stream_closed"
              : "aborted"
        );
      });

      next();
    })
  );
}

// Trace context for the request, from the session as it stands when the request arrives.
function initialTraceContext(req: Request, requestId: string): TraceContext {
  const session = req.session;
  const initialCompanyId = Number(session?.currentCompanyId) || undefined;
  const initialFactoryCompanyId = Number(session?.factoryCompanyId) || undefined;
  const initialLocationId = Number(session?.currentLocationId) || undefined;
  const initialUserId = session?.userId || req.user?.id;
  const buildVersion = process.env.BUILD_VERSION || process.env.RENDER_GIT_COMMIT?.substring(0, 8) || "dev";
  return {
    requestId,
    userId: initialUserId,
    companyId: initialCompanyId,
    factoryCompanyId: initialFactoryCompanyId,
    locationId: initialLocationId,
    buildVersion,
    source: "http",
  };
}

interface ResponseTracking {
  responseBytes: number;
  serverDestroyError: Error | undefined;
}

// Wraps res.write/end to count the bytes sent and res.destroy to remember a
// server-side destroy error. The returned object is updated as the response
// is written.
function trackResponse(res: Response): ResponseTracking {
  const tracking: ResponseTracking = { responseBytes: 0, serverDestroyError: undefined };

  const countChunk = (chunk: unknown): void => {
    if (chunk == null || typeof chunk === "function") return;
    tracking.responseBytes += Buffer.isBuffer(chunk) ? chunk.length : Buffer.byteLength(String(chunk));
  };

  // Both wrappers mirror the overload set of the method they replace and
  // dispatch on which trailing form the caller used, so the forwarded call is
  // checked against the real signature rather than an `any[]` spread.
  type WriteCallback = (error: Error | null | undefined) => void;
  const originalWrite = res.write.bind(res);
  (res as typeof res & { write: typeof res.write }).write = function (
    chunk: unknown,
    encodingOrCallback?: BufferEncoding | WriteCallback,
    callback?: WriteCallback
  ): boolean {
    countChunk(chunk);
    if (typeof encodingOrCallback === "function") return originalWrite(chunk, encodingOrCallback);
    if (encodingOrCallback === undefined) return originalWrite(chunk, callback);
    return originalWrite(chunk, encodingOrCallback, callback);
  };

  type EndCallback = () => void;
  const originalEnd = res.end.bind(res);
  (res as typeof res & { end: typeof res.end }).end = function (
    chunkOrCallback?: unknown,
    encodingOrCallback?: BufferEncoding | EndCallback,
    callback?: EndCallback
  ): Response {
    countChunk(chunkOrCallback);
    if (typeof chunkOrCallback === "function") return originalEnd(chunkOrCallback);
    if (typeof encodingOrCallback === "function") return originalEnd(chunkOrCallback, encodingOrCallback);
    if (encodingOrCallback === undefined) return originalEnd(chunkOrCallback, callback);
    return originalEnd(chunkOrCallback, encodingOrCallback, callback);
  };

  const originalDestroy = res.destroy.bind(res);
  (res as typeof res & { destroy: typeof res.destroy }).destroy = function (error?: Error): Response {
    if (error) tracking.serverDestroyError = error;
    return originalDestroy(error);
  };

  return tracking;
}

function serveHealthEndpoint(req: Request, res: Response): boolean {
  if (req.method === "GET" && req.path === "/api/health") {
    res
      .status(200)
      .json({ status: "ok", timestamp: new Date().toISOString(), uptimeSeconds: Math.floor(process.uptime()) });
    return true;
  }

  if (req.method === "GET" && req.path === "/api/health/metrics") {
    if (!isMonitoringRole(req)) {
      res.status(403).json({ message: "Admin or Developer access required." });
      return true;
    }
    res.status(200).json(getRequestMetricsSnapshot());
    return true;
  }

  return false;
}

// The activity history needs a selected company: answers 409 and returns true without one.
function rejectAuditLogWithoutCompany(req: Request, res: Response): boolean {
  if (req.method === "GET" && req.path === "/api/audit-log") {
    const companyId = Number(req.session?.currentCompanyId);
    if (!Number.isSafeInteger(companyId) || companyId <= 0) {
      res
        .status(409)
        .json({ message: "Select a company before viewing activity history.", code: "AUDIT_COMPANY_REQUIRED" });
      return true;
    }
  }
  return false;
}

// Endpoints answered by the logger itself, or rejected before routing.
// Returns true when the response has been handled.
function handleBuiltInEndpoint(req: Request, res: Response, requestId: string): boolean {
  if (handleClientObservability(req, res, requestId)) return true;
  if (handlePerformanceDashboard(req, res)) return true;
  if (serveHealthEndpoint(req, res)) return true;
  return rejectAuditLogWithoutCompany(req, res);
}

// Updates the trace context, aggregate counters and performance sample for a
// completed API request.
function recordRequestMetrics(req: Request, outcome: RequestOutcome, completionKind: RequestCompletionKind): void {
  const { method, routeTemplate, statusCode, durationMs, responseBytes, databaseMetrics } = outcome;
  const { userId, companyId, factoryCompanyId, locationId } = outcome;
  updateTraceContext({ routeTemplate, userId, companyId, factoryCompanyId, locationId });
  recordDuration(durationMs);
  metrics.dbQueryCount += databaseMetrics.dbQueryCount;
  metrics.dbDurationMs += databaseMetrics.dbDurationMs;
  recordPerformanceSample({
    method,
    routeTemplate,
    status: statusCode,
    durationMs,
    responseBytes,
    dbQueryCount: databaseMetrics.dbQueryCount,
    dbDurationMs: databaseMetrics.dbDurationMs,
  });
  if (completionKind === "finished") writeSuccessfulActivityAudit(req, statusCode);

  if (outcome.aborted) metrics.clientAbort += 1;
  else if (statusCode >= 500) metrics.serverError += 1;
  else if (outcome.expectedClientResponseCode) metrics.expectedClientResponse += 1;
  else if (statusCode >= 400) metrics.clientError += 1;
  else metrics.success += 1;

  if (outcome.isSlow) metrics.slow += 1;
}
