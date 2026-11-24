// Extracted from ./bandwidthDebug.ts: folds one finished response into the
// per-endpoint bandwidth aggregates and flags large responses.
import type { Request, Response } from "express";
import {
  normalizePath,
  getLargeResponseThresholdBytes,
  classifyCacheOutcome,
  requestCompanyContext,
  requestPageContext,
} from "./bandwidthDebugHelpers";
import { recordOperationalEvent } from "../lib/operationalEvents";
import { getRequestPerformanceMetrics } from "../lib/requestPerformanceContext";
import { aggregates } from "./bandwidthDebugHelpers2";

type EndpointAggregate = NonNullable<ReturnType<typeof aggregates.get>>;
type CacheOutcome = ReturnType<typeof classifyCacheOutcome>;

interface BandwidthSample {
  req: Request;
  res: Response;
  start: number;
  startHeapBytes: number;
  totalBytes: number;
}

function newEndpointAggregate(method: string, path: string): EndpointAggregate {
  return {
    method,
    path,
    requestCount: 0,
    errorCount: 0,
    totalResponseBytes: 0,
    maxResponseBytes: 0,
    totalDurationMs: 0,
    maxDurationMs: 0,
    totalHeapDeltaBytes: 0,
    maxHeapDeltaBytes: 0,
    dbQueryCount: 0,
    dbDurationMs: 0,
    status200Count: 0,
    status304Count: 0,
    otherStatusCount: 0,
    cacheHitCount: 0,
    cacheMissCount: 0,
    cacheRevalidationCount: 0,
    companyContexts: new Set<string>(),
    pageContexts: new Set<string>(),
  };
}

function countResponseStatus(aggregate: EndpointAggregate, statusCode: number): void {
  if (statusCode >= 500) aggregate.errorCount += 1;
  if (statusCode === 200) aggregate.status200Count += 1;
  else if (statusCode === 304) aggregate.status304Count += 1;
  else aggregate.otherStatusCount += 1;
}

function countCacheOutcome(aggregate: EndpointAggregate, cacheOutcome: CacheOutcome): void {
  if (cacheOutcome === "hit") aggregate.cacheHitCount += 1;
  else if (cacheOutcome === "miss") aggregate.cacheMissCount += 1;
  else if (cacheOutcome === "revalidated") aggregate.cacheRevalidationCount += 1;
}

export function recordBandwidthSample({ req, res, start, startHeapBytes, totalBytes }: BandwidthSample): void {
  const durationMs = Date.now() - start;
  const heapDeltaBytes = process.memoryUsage().heapUsed - startHeapBytes;
  const path = normalizePath(req);
  const key = `${req.method} ${path}`;
  const databaseMetrics = getRequestPerformanceMetrics();
  const aggregate = aggregates.get(key) ?? newEndpointAggregate(req.method, path);

  aggregate.requestCount += 1;
  countResponseStatus(aggregate, res.statusCode);
  const cacheOutcome = classifyCacheOutcome(res.statusCode, res.getHeader("X-ERP-Read-Cache"));
  countCacheOutcome(aggregate, cacheOutcome);
  const companyContext = requestCompanyContext(req);
  const pageContext = requestPageContext(req);
  if (companyContext) aggregate.companyContexts.add(companyContext);
  if (pageContext) aggregate.pageContexts.add(pageContext);
  aggregate.totalResponseBytes += totalBytes;
  aggregate.maxResponseBytes = Math.max(aggregate.maxResponseBytes, totalBytes);
  aggregate.totalDurationMs += durationMs;
  aggregate.maxDurationMs = Math.max(aggregate.maxDurationMs, durationMs);
  aggregate.totalHeapDeltaBytes += heapDeltaBytes;
  aggregate.maxHeapDeltaBytes = Math.max(aggregate.maxHeapDeltaBytes, heapDeltaBytes);
  aggregate.dbQueryCount += databaseMetrics.dbQueryCount;
  aggregate.dbDurationMs += databaseMetrics.dbDurationMs;
  aggregates.set(key, aggregate);

  const responseThresholdBytes = getLargeResponseThresholdBytes(path);
  if (totalBytes >= responseThresholdBytes) {
    recordOperationalEvent({
      category: "bandwidth",
      code: "large_http_response",
      severity: "warning",
      message: "Large HTTP response detected",
      method: req.method,
      path,
      status: res.statusCode,
      responseBytes: totalBytes,
      budgetBytes: responseThresholdBytes,
      durationMs,
      heapDeltaBytes,
      dbQueryCount: databaseMetrics.dbQueryCount,
      dbDurationMs: databaseMetrics.dbDurationMs,
      cacheOutcome,
      companyContext,
      pageContext,
    });
  }
}
