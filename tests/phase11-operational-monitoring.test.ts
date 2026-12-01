/**
 * Operational monitoring, exercised: the evaluator raises each threshold alert
 * from the configured limits, and GET /api/admin/operational-monitoring is an
 * Admin/Owner read that never carries request bodies, authorization headers,
 * SQL text or bound parameters.
 */
import { afterEach, describe, expect, it, vi } from "vitest";

import { withFactoryWorld } from "./helpers/rolledBackFactoryApp";
import {
  evaluateOperationalHealth,
  getOperationalThresholds,
} from "../server/services/operations/operationalHealthService";

type Metrics = Parameters<typeof evaluateOperationalHealth>[0];

function metrics(overrides: {
  serverErrorPercent?: number;
  slowPercent?: number;
  waiting?: number;
  heapUsed?: number;
  critical?: number;
}): Metrics {
  return {
    status: "ok",
    requests: { serverErrorPercent: overrides.serverErrorPercent ?? 0, slowPercent: overrides.slowPercent ?? 0 },
    databasePool: { waiting: overrides.waiting ?? 0 },
    process: { memoryMb: { heapUsed: overrides.heapUsed ?? 10 } },
    operationalEvents: {
      recent: Array.from({ length: overrides.critical ?? 0 }, () => ({ severity: "critical" })),
    },
  } as unknown as Metrics;
}

const saved = { ...process.env };
afterEach(() => {
  process.env = { ...saved };
});

describe("Phase 11 operational monitoring contracts: health evaluation", () => {
  it("is ok below every threshold", () => {
    expect(evaluateOperationalHealth(metrics({}))).toMatchObject({ status: "ok", alerts: [] });
  });

  it("raises error, latency, pool, memory and critical-event alerts", () => {
    const thresholds = getOperationalThresholds();
    const result = evaluateOperationalHealth(
      metrics({
        serverErrorPercent: thresholds.serverErrorPercentWarning,
        slowPercent: thresholds.slowRequestPercentWarning,
        waiting: thresholds.databasePoolWaitingWarning,
        heapUsed: thresholds.heapUsedMbWarning,
        critical: thresholds.recentCriticalEventsWarning,
      }),
      thresholds
    );
    expect(result.alerts.map((alert) => alert.code).sort()).toEqual([
      "database_pool_waiting",
      "heap_usage",
      "http_server_error_rate",
      "recent_critical_events",
      "slow_request_rate",
    ]);
    expect(result.status).toBe("degraded");
  });

  it("reads its limits from the OPS_* environment when the service loads", async () => {
    process.env.OPS_SERVER_ERROR_WARNING_PERCENT = "0.5";
    process.env.OPS_HEAP_CRITICAL_MB = "64";
    vi.resetModules();
    const fresh = await import("../server/services/operations/operationalHealthService");
    const thresholds = fresh.getOperationalThresholds();
    expect(thresholds.serverErrorPercentWarning).toBe(0.5);
    expect(thresholds.heapUsedMbCritical).toBe(64);
    expect(fresh.evaluateOperationalHealth(metrics({ heapUsed: 65 }), thresholds).status).toBe("critical");
  });
});

describe("GET /api/admin/operational-monitoring", () => {
  it("is a read-only Admin/Owner endpoint without request or database payloads", async () => {
    await withFactoryWorld(async (world) => {
      const res = await world.agent.get("/api/admin/operational-monitoring");
      expect(res.status, res.text).toBe(200);
      expect(res.body).toHaveProperty("status");
      expect(Array.isArray(res.body.alerts)).toBe(true);
      const serialized = JSON.stringify(res.body);
      for (const forbidden of ['"authorization"', '"cookie"', '"requestBody"', '"sql"', '"params"', '"password"']) {
        expect(serialized.includes(forbidden), forbidden).toBe(false);
      }

      const owner = await world.agentFor("Owner");
      expect((await owner.get("/api/admin/operational-monitoring")).status).toBe(200);
      const manager = await world.agentFor("Manager");
      expect((await manager.get("/api/admin/operational-monitoring")).status).toBe(403);
      expect((await world.agent.post("/api/admin/operational-monitoring").send({})).status).toBe(404);
    });
  });
});
