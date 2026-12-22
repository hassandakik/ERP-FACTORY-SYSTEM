import type { NextFunction, Request, RequestHandler, Response } from "express";
import type { RequestDatabaseBreakdown, RequestPerformanceMetrics } from "../lib/requestPerformanceContext";

/**
 * Performance measurement (Phase 0). Splits server time for an API request
 * into session load, main-pool wait, statement execution and the remainder,
 * so browser waterfalls can be separated into network vs server vs database.
 *
 * The `Server-Timing` header is opt-in for production (ERP_SERVER_TIMING=1)
 * and on by default elsewhere. It carries only rounded durations and counts:
 * no SQL, identifiers or tenant data.
 */
export function serverTimingEnabled(env: NodeJS.ProcessEnv = process.env): boolean {
  if (env.ERP_SERVER_TIMING === "1") return true;
  if (env.ERP_SERVER_TIMING === "0") return false;
  return env.NODE_ENV !== "production";
}

const SESSION_LOAD_LOCAL = "erpSessionLoadMs";

/** Wraps the session middleware to record how long loading the session took. */
export function timedSessionMiddleware(session: RequestHandler): RequestHandler {
  return (req: Request, res: Response, next: NextFunction) => {
    const startedAt = performance.now();
    session(req, res, (error?: unknown) => {
      res.locals[SESSION_LOAD_LOCAL] = performance.now() - startedAt;
      next(error as Parameters<NextFunction>[0]);
    });
  };
}

export function sessionLoadMs(res: Response): number | undefined {
  const value = res.locals?.[SESSION_LOAD_LOCAL];
  return typeof value === "number" && Number.isFinite(value) ? value : undefined;
}

type MetricsReader = () => RequestDatabaseBreakdown & RequestPerformanceMetrics;

export function formatServerTiming(
  metrics: RequestDatabaseBreakdown & RequestPerformanceMetrics,
  totalMs: number,
  sessionMs: number | undefined
): string {
  const round = (value: number) => Math.max(0, Math.round(value * 10) / 10);
  const parts = [
    `db;dur=${round(metrics.dbExecMs)};desc="statements ${metrics.dbStatementCount}"`,
    `pool;dur=${round(metrics.dbPoolWaitMs)};desc="leases ${metrics.dbLeaseCount}"`,
    `scope;desc="set_config ${metrics.dbScopeQueryCount}"`,
  ];
  if (sessionMs !== undefined) parts.push(`session;dur=${round(sessionMs)}`);
  parts.push(`app;dur=${round(totalMs)}`);
  return parts.join(", ");
}

/**
 * Adds the header just before the status line is written. Node's implicit
 * header path (res.end/res.json) also goes through writeHead.
 */
export function installServerTimingHeader(res: Response, readMetrics: MetricsReader, startedAt: number): void {
  const originalWriteHead = res.writeHead;
  res.writeHead = function (this: Response, ...args: unknown[]) {
    if (!res.headersSent) {
      try {
        res.setHeader(
          "Server-Timing",
          formatServerTiming(readMetrics(), performance.now() - startedAt, sessionLoadMs(res))
        );
      } catch {
        // Measurement must never break a response.
      }
    }
    return Reflect.apply(originalWriteHead, this, args) as Response;
  } as typeof res.writeHead;
}
