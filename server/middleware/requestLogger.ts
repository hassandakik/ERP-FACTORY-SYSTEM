/**
 * HTTP request logging and lightweight internal monitoring middleware.
 * Logs failures, slow requests, client disconnects and an optional sample of successful requests.
 * Never logs request/response bodies, credentials, cookies or auth headers.
 */
import { randomUUID } from "crypto";
import type { Request, Response, NextFunction } from "express";
import { logger } from "../lib/logger";
import { getExpectedClientResponseCode } from "../lib/expectedClientResponse";
import { recordOperationalEvent } from "../lib/operationalEvents";
import { handlePerformanceDashboard, recordPerformanceSample } from "../lib/performanceDashboard";
import { classifyRequestTiming, getSlowRequestThresholdMs } from "../lib/requestLoggingPolicy";
import { getRequestPerformanceMetrics, runWithRequestPerformanceContext } from "../lib/requestPerformanceContext";
import { normaliseRouteTemplate, runWithTraceContext, updateTraceContext } from "../lib/traceContext";
import { writeSuccessfulActivityAudit } from "./activityAudit";
import { handleClientObservability } from "./clientObservability";
import {
  SUCCESS_SAMPLE_RATE,
  CLIENT_ABORT_STATUS,
  SKIPPED_PATHS,
  metrics,
  normaliseRequestId,
  recordDuration,
  isMonitoringRole,
  isExpectedLongLivedStream,
  getRequestMetricsSnapshot,
} from "./requestLoggerHelpers";
export { resetRequestMetricsForTests, getRequestMetricsSnapshot } from "./requestLoggerHelpers";

type RequestCompletionKind = "finished" | "aborted" | "server_destroyed" | "stream_closed";

export function requestLogger(req: Request, res: Response, next: NextFunction): void {
  const start = Date.now();
  const requestId = normaliseRequestId(req.headers["x-request-id"]) || randomUUID();
  const session = req.session;
  const initialCompanyId = Number(session?.currentCompanyId) || undefined;
  const initialFactoryCompanyId = Number(session?.factoryCompanyId) || undefined;
  const initialLocationId = Number(session?.currentLocationId) || undefined;
  const initialUserId = session?.userId || req.user?.id;
  const buildVersion = process.env.BUILD_VERSION || process.env.RENDER_GIT_COMMIT?.substring(0, 8) || "dev";
  let responseBytes = 0;
  let serverDestroyError: Error | undefined;

  (req as unknown as { requestId: string }).requestId = requestId;
  res.setHeader("X-Request-Id", requestId);

  const countChunk = (chunk: unknown): void => {
    if (chunk == null || typeof chunk === "function") return;
    responseBytes += Buffer.isBuffer(chunk) ? chunk.length : Buffer.byteLength(String(chunk));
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
    if (error) serverDestroyError = error;
    return originalDestroy(error);
  };

  runWithTraceContext(
    {
      requestId,
      userId: initialUserId,
      companyId: initialCompanyId,
      factoryCompanyId: initialFactoryCompanyId,
      locationId: initialLocationId,
      buildVersion,
      source: "http",
    },
    () =>
      runWithRequestPerformanceContext(() => {
        if (handleClientObservability(req, res, requestId)) return;
        if (handlePerformanceDashboard(req, res)) return;

        if (req.method === "GET" && req.path === "/api/health") {
          res
            .status(200)
            .json({ status: "ok", timestamp: new Date().toISOString(), uptimeSeconds: Math.floor(process.uptime()) });
          return;
        }

        if (req.method === "GET" && req.path === "/api/health/metrics") {
          if (!isMonitoringRole(req)) {
            res.status(403).json({ message: "Admin or Developer access required." });
            return;
          }
          res.status(200).json(getRequestMetricsSnapshot());
          return;
        }

        if (req.method === "GET" && req.path === "/api/audit-log") {
          const companyId = Number(req.session?.currentCompanyId);
          if (!Number.isSafeInteger(companyId) || companyId <= 0) {
            res
              .status(409)
              .json({ message: "Select a company before viewing activity history.", code: "AUDIT_COMPANY_REQUIRED" });
            return;
          }
        }

        if (req.path.startsWith("/api/")) {
          metrics.total += 1;
          metrics.active += 1;
        }

        let finalized = false;
        const finalizeRequest = (completionKind: RequestCompletionKind) => {
          const { method, path } = req;
          if (finalized || !path.startsWith("/api/")) return;
          finalized = true;

          metrics.active = Math.max(0, metrics.active - 1);
          if (completionKind === "stream_closed") {
            metrics.streamClosed += 1;
            return;
          }

          const aborted = completionKind === "aborted";
          const serverDestroyed = completionKind === "server_destroyed";
          const statusCode = aborted ? CLIENT_ABORT_STATUS : serverDestroyed ? 500 : res.statusCode;
          const durationMs = Date.now() - start;
          const routeTemplate = normaliseRouteTemplate(path, req.route?.path, req.baseUrl || "");
          const databaseMetrics = getRequestPerformanceMetrics();
          const currentSession = req.session;
          const userId = currentSession?.userId || req.user?.id;
          const companyId = Number(currentSession?.currentCompanyId) || undefined;
          const factoryCompanyId = Number(currentSession?.factoryCompanyId) || undefined;
          const locationId = Number(currentSession?.currentLocationId) || undefined;
          const timingClass = classifyRequestTiming(routeTemplate);
          const slowRequestThresholdMs = getSlowRequestThresholdMs(routeTemplate);
          const expectedClientResponseCode = aborted ? undefined : getExpectedClientResponseCode(res);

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

          if (aborted) metrics.clientAbort += 1;
          else if (statusCode >= 500) metrics.serverError += 1;
          else if (expectedClientResponseCode) metrics.expectedClientResponse += 1;
          else if (statusCode >= 400) metrics.clientError += 1;
          else metrics.success += 1;

          const isSlow = durationMs >= slowRequestThresholdMs;
          if (isSlow) metrics.slow += 1;

          if (aborted) {
            logger.warn("Client disconnected before response completed", {
              module: "http",
              action: "client_abort",
              requestId,
              routeTemplate,
              ...(userId != null ? { userId } : {}),
              ...(companyId != null ? { companyId } : {}),
              ...(factoryCompanyId != null ? { factoryCompanyId } : {}),
              ...(locationId != null ? { locationId } : {}),
              status: CLIENT_ABORT_STATUS,
              durationMs,
              responseBytes,
              dbQueryCount: databaseMetrics.dbQueryCount,
              dbDurationMs: Math.round(databaseMetrics.dbDurationMs),
              slow: isSlow,
              thresholdMs: slowRequestThresholdMs,
              thresholdClass: timingClass,
              responseStarted: res.headersSent,
            });
            return;
          }

          if (statusCode >= 500) {
            recordOperationalEvent({
              category: "error",
              code: "http_server_error",
              severity: "critical",
              message: "HTTP server error detected",
              requestId,
              method,
              path: routeTemplate,
              status: statusCode,
              durationMs,
              responseBytes,
              dbQueryCount: databaseMetrics.dbQueryCount,
              dbDurationMs: databaseMetrics.dbDurationMs,
              ...(userId != null ? { userId: Number(userId) } : {}),
              ...(companyId != null ? { companyId } : {}),
            });
            return;
          }

          if (SKIPPED_PATHS.has(path)) return;
          const isFailure = statusCode >= 400 && !expectedClientResponseCode;
          const sampledSuccess =
            !isFailure && !expectedClientResponseCode && SUCCESS_SAMPLE_RATE > 0 && Math.random() < SUCCESS_SAMPLE_RATE;
          if (!isFailure && !isSlow && !sampledSuccess && !expectedClientResponseCode) return;

          const level = expectedClientResponseCode ? "info" : statusCode >= 400 || isSlow ? "warn" : "info";
          const message = expectedClientResponseCode
            ? "Request requires an expected client confirmation"
            : `${method} ${routeTemplate} ${statusCode}`;
          const action = expectedClientResponseCode
            ? `expected_client_response.${expectedClientResponseCode}`
            : isSlow
              ? "slow_request"
              : "request";
          logger[level](message, {
            module: "http",
            action,
            requestId,
            routeTemplate,
            ...(userId != null ? { userId } : {}),
            ...(companyId != null ? { companyId } : {}),
            ...(factoryCompanyId != null ? { factoryCompanyId } : {}),
            ...(locationId != null ? { locationId } : {}),
            status: statusCode,
            durationMs,
            responseBytes,
            dbQueryCount: databaseMetrics.dbQueryCount,
            dbDurationMs: Math.round(databaseMetrics.dbDurationMs),
            slow: isSlow,
            thresholdMs: slowRequestThresholdMs,
            thresholdClass: timingClass,
            ...(expectedClientResponseCode ? { expectedClientResponseCode } : {}),
          });
        };

        res.on("finish", () => finalizeRequest("finished"));
        res.on("close", () => {
          if (res.writableFinished) return;
          finalizeRequest(
            serverDestroyError ? "server_destroyed" : isExpectedLongLivedStream(req, res) ? "stream_closed" : "aborted"
          );
        });

        next();
      })
  );
}
