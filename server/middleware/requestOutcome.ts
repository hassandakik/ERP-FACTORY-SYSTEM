// Extracted from ./requestLogger.ts: describes and logs how an API request completed.
import type { Request, Response } from "express";
import { logger } from "../lib/logger";
import { getExpectedClientResponseCode } from "../lib/expectedClientResponse";
import { recordOperationalEvent } from "../lib/operationalEvents";
import { classifyRequestTiming, getSlowRequestThresholdMs } from "../lib/requestLoggingPolicy";
import { getRequestDatabaseBreakdown, getRequestPerformanceMetrics } from "../lib/requestPerformanceContext";
import { sessionLoadMs } from "./serverTiming";
import { normaliseRouteTemplate } from "../lib/traceContext";
import { CLIENT_ABORT_STATUS, SKIPPED_PATHS, SUCCESS_SAMPLE_RATE } from "./requestLoggerHelpers";

export type RequestCompletionKind = "finished" | "aborted" | "server_destroyed" | "stream_closed";

interface CompletedRequest {
  req: Request;
  res: Response;
  start: number;
  requestId: string;
  responseBytes: number;
  completionKind: RequestCompletionKind;
}

export function describeRequestOutcome({
  req,
  res,
  start,
  requestId,
  responseBytes,
  completionKind,
}: CompletedRequest) {
  const { method, path } = req;
  const aborted = completionKind === "aborted";
  const serverDestroyed = completionKind === "server_destroyed";
  const statusCode = aborted ? CLIENT_ABORT_STATUS : serverDestroyed ? 500 : res.statusCode;
  const durationMs = Date.now() - start;
  const routeTemplate = normaliseRouteTemplate(path, req.route?.path, req.baseUrl || "");
  const databaseMetrics = getRequestPerformanceMetrics();
  const databaseBreakdown = getRequestDatabaseBreakdown();
  const sessionMs = sessionLoadMs(res);
  const currentSession = req.session;
  const userId = currentSession?.userId || req.user?.id;
  const companyId = Number(currentSession?.currentCompanyId) || undefined;
  const factoryCompanyId = Number(currentSession?.factoryCompanyId) || undefined;
  const locationId = Number(currentSession?.currentLocationId) || undefined;
  const timingClass = classifyRequestTiming(routeTemplate);
  const slowRequestThresholdMs = getSlowRequestThresholdMs(routeTemplate);
  const expectedClientResponseCode = aborted ? undefined : getExpectedClientResponseCode(res);
  const isSlow = durationMs >= slowRequestThresholdMs;

  return {
    requestId,
    method,
    path,
    aborted,
    statusCode,
    durationMs,
    responseBytes,
    routeTemplate,
    databaseMetrics,
    databaseBreakdown,
    sessionMs,
    userId,
    companyId,
    factoryCompanyId,
    locationId,
    timingClass,
    slowRequestThresholdMs,
    expectedClientResponseCode,
    isSlow,
  };
}

export type RequestOutcome = ReturnType<typeof describeRequestOutcome>;

// The user, company, factory company and location ids that are known for the request.
function requestScopeFields({ userId, companyId, factoryCompanyId, locationId }: RequestOutcome) {
  return {
    ...(userId != null ? { userId } : {}),
    ...(companyId != null ? { companyId } : {}),
    ...(factoryCompanyId != null ? { factoryCompanyId } : {}),
    ...(locationId != null ? { locationId } : {}),
  };
}

// Where the request's database time went (Phase 0 measurement fields).
function databaseBreakdownFields({ databaseBreakdown, sessionMs }: RequestOutcome) {
  return {
    dbPoolWaitMs: Math.round(databaseBreakdown.dbPoolWaitMs),
    dbExecMs: Math.round(databaseBreakdown.dbExecMs),
    dbStatementCount: databaseBreakdown.dbStatementCount,
    dbLeaseCount: databaseBreakdown.dbLeaseCount,
    ...(sessionMs !== undefined ? { sessionMs: Math.round(sessionMs) } : {}),
  };
}

export function logClientAbort(outcome: RequestOutcome, res: Response): void {
  const { requestId, routeTemplate, durationMs, responseBytes, databaseMetrics } = outcome;
  logger.warn("Client disconnected before response completed", {
    module: "http",
    action: "client_abort",
    requestId,
    routeTemplate,
    ...requestScopeFields(outcome),
    status: CLIENT_ABORT_STATUS,
    durationMs,
    responseBytes,
    dbQueryCount: databaseMetrics.dbQueryCount,
    dbDurationMs: Math.round(databaseMetrics.dbDurationMs),
    ...databaseBreakdownFields(outcome),
    slow: outcome.isSlow,
    thresholdMs: outcome.slowRequestThresholdMs,
    thresholdClass: outcome.timingClass,
    responseStarted: res.headersSent,
  });
}

export function recordServerErrorEvent(outcome: RequestOutcome): void {
  const {
    requestId,
    method,
    routeTemplate,
    statusCode,
    durationMs,
    responseBytes,
    databaseMetrics,
    userId,
    companyId,
  } = outcome;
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
}

// Failures, slow requests, expected client responses and a sample of
// successful requests are logged; everything else stays quiet.
function shouldLogCompletedRequest({ path, statusCode, expectedClientResponseCode, isSlow }: RequestOutcome): boolean {
  if (SKIPPED_PATHS.has(path)) return false;
  const isFailure = statusCode >= 400 && !expectedClientResponseCode;
  const sampledSuccess =
    !isFailure && !expectedClientResponseCode && SUCCESS_SAMPLE_RATE > 0 && Math.random() < SUCCESS_SAMPLE_RATE;
  if (!isFailure && !isSlow && !sampledSuccess && !expectedClientResponseCode) return false;
  return true;
}

function completedRequestLogLabels({
  method,
  routeTemplate,
  statusCode,
  expectedClientResponseCode,
  isSlow,
}: RequestOutcome): { level: "info" | "warn"; message: string; action: string } {
  const level = expectedClientResponseCode ? "info" : statusCode >= 400 || isSlow ? "warn" : "info";
  const message = expectedClientResponseCode
    ? "Request requires an expected client confirmation"
    : `${method} ${routeTemplate} ${statusCode}`;
  const action = expectedClientResponseCode
    ? `expected_client_response.${expectedClientResponseCode}`
    : isSlow
      ? "slow_request"
      : "request";
  return { level, message, action };
}

export function logCompletedRequest(outcome: RequestOutcome): void {
  if (!shouldLogCompletedRequest(outcome)) return;

  const { requestId, routeTemplate, statusCode, durationMs, responseBytes, databaseMetrics } = outcome;
  const { expectedClientResponseCode } = outcome;
  const { level, message, action } = completedRequestLogLabels(outcome);
  logger[level](message, {
    module: "http",
    action,
    requestId,
    routeTemplate,
    ...requestScopeFields(outcome),
    status: statusCode,
    durationMs,
    responseBytes,
    dbQueryCount: databaseMetrics.dbQueryCount,
    dbDurationMs: Math.round(databaseMetrics.dbDurationMs),
    ...databaseBreakdownFields(outcome),
    slow: outcome.isSlow,
    thresholdMs: outcome.slowRequestThresholdMs,
    thresholdClass: outcome.timingClass,
    ...(expectedClientResponseCode ? { expectedClientResponseCode } : {}),
  });
}
