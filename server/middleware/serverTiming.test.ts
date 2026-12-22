import { describe, expect, it } from "vitest";
import { formatServerTiming, serverTimingEnabled } from "./serverTiming";
import {
  bindRequestDatabaseBreakdown,
  getRequestPerformanceMetrics,
  recordDatabasePoolWait,
  recordDatabaseQuery,
  recordDatabaseScopeQuery,
  recordDatabaseStatement,
  runWithRequestPerformanceContext,
} from "../lib/requestPerformanceContext";

describe("serverTimingEnabled", () => {
  it("is off in production unless explicitly enabled", () => {
    expect(serverTimingEnabled({ NODE_ENV: "production" })).toBe(false);
    expect(serverTimingEnabled({ NODE_ENV: "production", ERP_SERVER_TIMING: "1" })).toBe(true);
    expect(serverTimingEnabled({ NODE_ENV: "development" })).toBe(true);
    expect(serverTimingEnabled({ NODE_ENV: "development", ERP_SERVER_TIMING: "0" })).toBe(false);
  });
});

describe("request database breakdown", () => {
  it("separates pool wait, statement execution and scope queries without changing legacy metrics", () => {
    runWithRequestPerformanceContext(() => {
      const read = bindRequestDatabaseBreakdown();
      recordDatabasePoolWait(4.25);
      recordDatabaseScopeQuery();
      recordDatabaseStatement(10);
      recordDatabaseStatement(2.5);
      recordDatabaseQuery(14);
      expect(getRequestPerformanceMetrics()).toEqual({ dbQueryCount: 1, dbDurationMs: 14 });
      const metrics = read();
      expect(metrics).toMatchObject({
        dbPoolWaitMs: 4.25,
        dbLeaseCount: 1,
        dbExecMs: 12.5,
        dbStatementCount: 2,
        dbScopeQueryCount: 1,
      });
      expect(formatServerTiming(metrics, 30.04, 1.26)).toBe(
        'db;dur=12.5;desc="statements 2", pool;dur=4.3;desc="leases 1", scope;desc="set_config 1", session;dur=1.3, app;dur=30'
      );
    });
  });

  it("ignores recordings outside a request context", () => {
    expect(() => {
      recordDatabasePoolWait(1);
      recordDatabaseStatement(1);
      recordDatabaseScopeQuery();
    }).not.toThrow();
  });
});
