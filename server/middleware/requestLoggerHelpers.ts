// Extracted from ./requestLogger.ts
import { hasRolePermissionIgnoringCase } from "@shared/accessControlV2RolePermissions";
import type { Request, Response } from "express";
import { pool } from "../db";
import { getOperationalEventSnapshot } from "../lib/operationalEvents";
import { getSlowRequestThresholdConfig } from "../lib/requestLoggingPolicy";
import { getBandwidthDiagnosticSnapshot } from "./bandwidthDebug";

export const SUCCESS_SAMPLE_RATE = Math.min(1, Math.max(0, Number(process.env.REQUEST_LOG_SAMPLE_RATE || 0)));

export const CLIENT_ABORT_STATUS = 499;

export const SKIPPED_PATHS = new Set([
  "/api/auth/me",
  "/api/health",
  "/api/health/db",
  "/api/health/metrics",
  "/api/health/performance",
  "/api/health/performance.json",
  "/api/boot",
  "/api/csrf-token",
]);

const startedAt = Date.now();

type DurationBucket = "under100" | "under500" | "under1000" | "under5000" | "over5000";

interface RequestMetrics {
  total: number;
  active: number;
  success: number;
  expectedClientResponse: number;
  clientError: number;
  clientAbort: number;
  streamClosed: number;
  serverError: number;
  slow: number;
  durationTotalMs: number;
  durationMaxMs: number;
  dbQueryCount: number;
  dbDurationMs: number;
  durationBuckets: Record<DurationBucket, number>;
}

export const metrics: RequestMetrics = {
  total: 0,
  active: 0,
  success: 0,
  expectedClientResponse: 0,
  clientError: 0,
  clientAbort: 0,
  streamClosed: 0,
  serverError: 0,
  slow: 0,
  durationTotalMs: 0,
  durationMaxMs: 0,
  dbQueryCount: 0,
  dbDurationMs: 0,
  durationBuckets: { under100: 0, under500: 0, under1000: 0, under5000: 0, over5000: 0 },
};

export function normaliseRequestId(value: unknown): string | undefined {
  if (typeof value !== "string") return undefined;
  const trimmed = value.trim();
  return /^[A-Za-z0-9._:-]{8,128}$/.test(trimmed) ? trimmed : undefined;
}

export function recordDuration(durationMs: number): void {
  metrics.durationTotalMs += durationMs;
  metrics.durationMaxMs = Math.max(metrics.durationMaxMs, durationMs);
  if (durationMs < 100) metrics.durationBuckets.under100 += 1;
  else if (durationMs < 500) metrics.durationBuckets.under500 += 1;
  else if (durationMs < 1000) metrics.durationBuckets.under1000 += 1;
  else if (durationMs < 5000) metrics.durationBuckets.under5000 += 1;
  else metrics.durationBuckets.over5000 += 1;
}

function percentage(part: number, total: number): number {
  if (total <= 0) return 0;
  return Math.round((part / total) * 10000) / 100;
}

export function isMonitoringRole(req: Request): boolean {
  const role = String(req.session?.currentRole || req.user?.role || "").toLowerCase();
  return hasRolePermissionIgnoringCase(role, "system.admin");
}

export function isExpectedLongLivedStream(req: Request, res: Response): boolean {
  const accept = String(req.headers.accept || "").toLowerCase();
  const contentType = String(res.getHeader?.("content-type") || "").toLowerCase();
  return accept.includes("text/event-stream") || contentType.includes("text/event-stream");
}

export function resetRequestMetricsForTests(): void {
  metrics.total = 0;
  metrics.active = 0;
  metrics.success = 0;
  metrics.expectedClientResponse = 0;
  metrics.clientError = 0;
  metrics.clientAbort = 0;
  metrics.streamClosed = 0;
  metrics.serverError = 0;
  metrics.slow = 0;
  metrics.durationTotalMs = 0;
  metrics.durationMaxMs = 0;
  metrics.dbQueryCount = 0;
  metrics.dbDurationMs = 0;
  metrics.durationBuckets.under100 = 0;
  metrics.durationBuckets.under500 = 0;
  metrics.durationBuckets.under1000 = 0;
  metrics.durationBuckets.under5000 = 0;
  metrics.durationBuckets.over5000 = 0;
}

export function getRequestMetricsSnapshot() {
  const memory = process.memoryUsage();
  const poolMax = Number(pool.options?.max || 0);
  const poolTotal = Number(pool.totalCount || 0);
  const poolIdle = Number(pool.idleCount || 0);
  const poolWaiting = Number(pool.waitingCount || 0);
  const resolved = metrics.success + metrics.expectedClientResponse + metrics.clientError + metrics.serverError;
  const measuredCompleted = resolved + metrics.clientAbort;
  const completed = measuredCompleted + metrics.streamClosed;
  const slowRequestThresholdsMs = getSlowRequestThresholdConfig();

  return {
    status: poolWaiting > 0 ? "degraded" : "ok",
    timestamp: new Date().toISOString(),
    process: {
      uptimeSeconds: Math.floor(process.uptime()),
      startedAt: new Date(startedAt).toISOString(),
      nodeEnv: process.env.NODE_ENV || "development",
      memoryMb: {
        rss: Math.round(memory.rss / 1024 / 1024),
        heapUsed: Math.round(memory.heapUsed / 1024 / 1024),
        heapTotal: Math.round(memory.heapTotal / 1024 / 1024),
      },
    },
    requests: {
      total: metrics.total,
      active: metrics.active,
      completed,
      measuredCompleted,
      success: metrics.success,
      expectedClientResponse: metrics.expectedClientResponse,
      clientError: metrics.clientError,
      clientAbort: metrics.clientAbort,
      streamClosed: metrics.streamClosed,
      serverError: metrics.serverError,
      slow: metrics.slow,
      averageDurationMs: measuredCompleted > 0 ? Math.round(metrics.durationTotalMs / measuredCompleted) : 0,
      maxDurationMs: metrics.durationMaxMs,
      slowPercent: percentage(metrics.slow, measuredCompleted),
      clientAbortPercent: percentage(metrics.clientAbort, measuredCompleted),
      serverErrorPercent: percentage(metrics.serverError, resolved),
      slowRequestThresholdMs: slowRequestThresholdsMs.default,
      slowRequestThresholdsMs,
      durationBuckets: { ...metrics.durationBuckets },
      database: {
        queryCount: metrics.dbQueryCount,
        totalDurationMs: Math.round(metrics.dbDurationMs),
        averageQueriesPerRequest:
          measuredCompleted > 0 ? Math.round((metrics.dbQueryCount / measuredCompleted) * 100) / 100 : 0,
        averageDurationMsPerRequest: measuredCompleted > 0 ? Math.round(metrics.dbDurationMs / measuredCompleted) : 0,
      },
    },
    databasePool: {
      max: poolMax,
      total: poolTotal,
      idle: poolIdle,
      active: Math.max(0, poolTotal - poolIdle),
      waiting: poolWaiting,
      utilizationPercent: poolMax > 0 ? Math.round(((poolTotal - poolIdle) / poolMax) * 100) : null,
    },
    bandwidth: getBandwidthDiagnosticSnapshot(),
    operationalEvents: getOperationalEventSnapshot(),
  };
}
