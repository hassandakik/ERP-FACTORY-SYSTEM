import type { Request, Response, NextFunction } from "express";
import {
  DEFAULT_API_WINDOW_BUDGET_MB,
  DEFAULT_STATIC_WINDOW_BUDGET_MB,
  DEFAULT_ENDPOINT_WINDOW_BUDGET_MB,
  getBandwidthBudgetConfig,
  positiveNumber,
  normalizePath,
  isApiPath,
  isStaticAsset,
  isDocumentOrExportPath,
  getLargeResponseThresholdBytes,
  classifyCacheOutcome,
  isSuspectedLoop,
  requestCompanyContext,
  requestPageContext,
} from "./bandwidthDebugHelpers";
import { recordOperationalEvent } from "../lib/operationalEvents";
import { runWithRequestPerformanceContext } from "../lib/requestPerformanceContext";
import {
  DEFAULT_LOG_TOP_N,
  MAX_LOG_TOP_N,
  aggregates,
  sortRows,
  calculateRankScore,
  evaluateBandwidthBudgets,
  type BandwidthDiagnosticSnapshot,
} from "./bandwidthDebugHelpers2";
import { recordBandwidthSample } from "./bandwidthRequestSample";

const DEFAULT_REPORT_INTERVAL_MS = 5 * 60 * 1000;

let reportTimer: NodeJS.Timeout | undefined;
let latestDiagnosticSnapshot: BandwidthDiagnosticSnapshot = {
  generatedAt: null,
  windowMs: DEFAULT_REPORT_INTERVAL_MS,
  endpointCount: 0,
  apiEndpointCount: 0,
  staticAssetCount: 0,
  totalApiResponseBytes: 0,
  totalStaticAssetResponseBytes: 0,
  budgets: {
    apiWindowBytes: DEFAULT_API_WINDOW_BUDGET_MB * 1024 * 1024,
    staticWindowBytes: DEFAULT_STATIC_WINDOW_BUDGET_MB * 1024 * 1024,
    endpointWindowBytes: DEFAULT_ENDPOINT_WINDOW_BUDGET_MB * 1024 * 1024,
  },
  violations: [],
  ranked: [],
  staticAssets: [],
};

function emitRanking(): void {
  if (aggregates.size === 0) return;

  const logTopN = Math.min(
    MAX_LOG_TOP_N,
    Math.round(
      positiveNumber(process.env.BANDWIDTH_DEBUG_LOG_TOP_N || process.env.BANDWIDTH_DEBUG_TOP_N, DEFAULT_LOG_TOP_N)
    )
  );
  const windowMs = positiveNumber(process.env.BANDWIDTH_DEBUG_REPORT_INTERVAL_MS, DEFAULT_REPORT_INTERVAL_MS);
  const all = [...aggregates.values()];
  const apiAggregates = all.filter((aggregate) => isApiPath(aggregate.path));
  const staticAggregates = all.filter((aggregate) => isStaticAsset(aggregate.path));

  if (apiAggregates.length === 0 && staticAggregates.length === 0) {
    aggregates.clear();
    return;
  }

  const budgetSnapshot = evaluateBandwidthBudgets(apiAggregates, staticAggregates);
  const fullApiRows = sortRows(apiAggregates, windowMs);
  const fullStaticRows = sortRows(staticAggregates, windowMs);
  const generatedAt = new Date().toISOString();

  latestDiagnosticSnapshot = {
    generatedAt,
    windowMs,
    endpointCount: all.length,
    apiEndpointCount: apiAggregates.length,
    staticAssetCount: staticAggregates.length,
    totalApiResponseBytes: budgetSnapshot.totalApiResponseBytes,
    totalStaticAssetResponseBytes: budgetSnapshot.totalStaticAssetResponseBytes,
    budgets: { ...budgetSnapshot.config },
    violations: budgetSnapshot.violations.map((violation) => ({ ...violation })),
    ranked: fullApiRows.map((row) => ({ ...row })),
    staticAssets: fullStaticRows.map((row) => ({ ...row })),
  };

  recordOperationalEvent({
    category: "bandwidth",
    code: "endpoint_performance_ranking",
    severity: "info",
    message: "Ranked endpoint performance and bandwidth snapshot",
    endpointCount: all.length,
    apiEndpointCount: apiAggregates.length,
    staticAssetCount: staticAggregates.length,
    windowMs,
    totalApiResponseBytes: budgetSnapshot.totalApiResponseBytes,
    totalStaticAssetResponseBytes: budgetSnapshot.totalStaticAssetResponseBytes,
    apiWindowBudgetBytes: budgetSnapshot.config.apiWindowBytes,
    staticWindowBudgetBytes: budgetSnapshot.config.staticWindowBytes,
    endpointWindowBudgetBytes: budgetSnapshot.config.endpointWindowBytes,
    ranked: fullApiRows.slice(0, logTopN),
    staticAssets: fullStaticRows.slice(0, logTopN),
  });

  recordBudgetViolationEvents(budgetSnapshot.violations, [...fullApiRows, ...fullStaticRows], windowMs);

  aggregates.clear();
}

type DiagnosticRow = ReturnType<typeof sortRows>[number];
type BudgetViolation = ReturnType<typeof evaluateBandwidthBudgets>["violations"][number];

// One warning event per budget violation, carrying the offending endpoint's
// figures when the endpoint is among the ranked rows.
function recordBudgetViolationEvents(violations: BudgetViolation[], rows: DiagnosticRow[], windowMs: number): void {
  for (const violation of violations) {
    const endpoint = rows.find((row) => row.method === violation.method && row.path === violation.path);
    recordOperationalEvent({
      category: "bandwidth",
      code: violation.code,
      severity: "warning",
      message: violation.message,
      method: violation.method,
      path: violation.path,
      responseBytes: violation.observedBytes,
      budgetBytes: violation.budgetBytes,
      windowMs,
      requests: endpoint?.requests,
      averageResponseBytes: endpoint?.averageResponseBytes,
      maxResponseBytes: endpoint?.maxResponseBytes,
      status200: endpoint?.status200,
      status304: endpoint?.status304,
      cacheHits: endpoint?.cacheHits,
      cacheMisses: endpoint?.cacheMisses,
      cacheRevalidations: endpoint?.cacheRevalidations,
      suspectedLoop: endpoint?.suspectedLoop,
      companyContexts: endpoint?.companyContexts,
      pageContexts: endpoint?.pageContexts,
    });
  }
}

function ensureReportTimer(): void {
  if (reportTimer) return;
  const intervalMs = positiveNumber(process.env.BANDWIDTH_DEBUG_REPORT_INTERVAL_MS, DEFAULT_REPORT_INTERVAL_MS);
  reportTimer = setInterval(emitRanking, intervalMs);
  reportTimer.unref();
}

export function getBandwidthDiagnosticSnapshot(): BandwidthDiagnosticSnapshot {
  return {
    ...latestDiagnosticSnapshot,
    budgets: { ...latestDiagnosticSnapshot.budgets },
    violations: latestDiagnosticSnapshot.violations.map((violation) => ({ ...violation })),
    ranked: latestDiagnosticSnapshot.ranked.map((row) => ({ ...row })),
    staticAssets: latestDiagnosticSnapshot.staticAssets.map((row) => ({ ...row })),
  };
}

export function bandwidthDebugMiddleware(req: Request, res: Response, next: NextFunction): void {
  if (process.env.BANDWIDTH_DEBUG !== "true") return next();

  ensureReportTimer();
  runWithRequestPerformanceContext(() => {
    const start = Date.now();
    const startHeapBytes = process.memoryUsage().heapUsed;
    let totalBytes = 0;
    let finalized = false;

    const originalWrite = res.write.bind(res);
    (res as typeof res & { write: typeof res.write }).write = function (chunk: unknown, ...args: unknown[]): boolean {
      if (chunk != null) totalBytes += Buffer.isBuffer(chunk) ? chunk.length : Buffer.byteLength(String(chunk));
      return originalWrite(...([chunk, ...args] as Parameters<typeof originalWrite>));
    };

    const originalEnd = res.end.bind(res);
    (res as typeof res & { end: typeof res.end }).end = function (chunk?: unknown, ...args: unknown[]): Response {
      if (chunk != null && typeof chunk !== "function") {
        totalBytes += Buffer.isBuffer(chunk) ? chunk.length : Buffer.byteLength(String(chunk));
      }
      originalEnd(...([chunk, ...args] as Parameters<typeof originalEnd>));

      if (!finalized) {
        finalized = true;
        recordBandwidthSample({ req, res, start, startHeapBytes, totalBytes });
      }
      return res;
    };

    next();
  });
}

export const __bandwidthDebugTesting = {
  emitRanking,
  normalizePath,
  isApiPath,
  isStaticAsset,
  isDocumentOrExportPath,
  getLargeResponseThresholdBytes,
  calculateRankScore,
  evaluateBandwidthBudgets,
  getBandwidthBudgetConfig,
  getBandwidthDiagnosticSnapshot,
  classifyCacheOutcome,
  isSuspectedLoop,
  requestCompanyContext,
  requestPageContext,
  clear(): void {
    aggregates.clear();
    latestDiagnosticSnapshot = {
      generatedAt: null,
      windowMs: DEFAULT_REPORT_INTERVAL_MS,
      endpointCount: 0,
      apiEndpointCount: 0,
      staticAssetCount: 0,
      totalApiResponseBytes: 0,
      totalStaticAssetResponseBytes: 0,
      budgets: {
        apiWindowBytes: DEFAULT_API_WINDOW_BUDGET_MB * 1024 * 1024,
        staticWindowBytes: DEFAULT_STATIC_WINDOW_BUDGET_MB * 1024 * 1024,
        endpointWindowBytes: DEFAULT_ENDPOINT_WINDOW_BUDGET_MB * 1024 * 1024,
      },
      violations: [],
      ranked: [],
      staticAssets: [],
    };
  },
};
