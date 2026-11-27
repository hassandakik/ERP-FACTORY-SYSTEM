import { describe, expect, it } from "vitest";
import { buildOperationalDiagnosticReport } from "../server/services/operations/operationalDiagnosticReport";

const event = {
  category: "error" as const,
  code: "request_failed",
  severity: "warning" as const,
  timestamp: "2026-11-27T10:00:00.000Z",
  companyId: 7,
  status: 500,
  durationMs: 42,
  message: "SECRET_PAYLOAD",
  path: "/api/SECRET_PAYLOAD",
  userId: 123,
  ranked: [{ password: "SECRET_PAYLOAD" }],
  requestId: "00000000-0000-4000-8000-000000000001",
};
const snapshot = {
  status: "degraded" as const,
  generatedAt: event.timestamp,
  buildVersion: "123abcd",
  summary: {
    uptimeSeconds: 100,
    serverErrorPercent: 5,
    slowRequestPercent: 6,
    activeRequests: 2,
    databasePoolWaiting: 1,
    databasePoolUtilizationPercent: 60,
    heapUsedMb: 90,
    recentCriticalEvents: 0,
    privateExtra: "SECRET_PAYLOAD",
  },
  alerts: [
    {
      code: "http_server_error_rate",
      status: "degraded" as const,
      value: 5,
      threshold: 1,
      unit: "percent",
      message: "SECRET_PAYLOAD",
    },
  ],
  events: {
    counts: { error: 4, bandwidth: 0, integrity: 0 },
    severityCounts: { info: 0, warning: 4, critical: 0 },
    byCode: [],
    recent: [
      event,
      { ...event, requestId: "SECRET_PAYLOAD" },
      { ...event, companyId: 8, code: "other_company" },
      { ...event, companyId: undefined, code: "unscoped" },
    ],
  },
};

describe("portable operational diagnostics", () => {
  it("keeps correlation evidence and metrics without copying free-form payloads", () => {
    const report = buildOperationalDiagnosticReport(snapshot, 7);
    expect(report.scope).toBe("current-process");
    expect(report.eventScopeCompanyId).toBe(7);
    expect(report.recentEvents).toHaveLength(2);
    expect(report.recentEvents[0]).toMatchObject({ requestId: event.requestId, companyId: 7, status: 500 });
    expect(report.recentEvents[1].requestId).toBeUndefined();
    expect(JSON.stringify(report)).not.toContain("SECRET_PAYLOAD");
    expect(report.recentEvents[0]).not.toHaveProperty("userId");
    expect(buildOperationalDiagnosticReport({ ...snapshot, buildVersion: "SECRET_PAYLOAD" }, 7).buildVersion).toBe(
      "unknown"
    );
  });

  it("fails closed when the company scope is missing or invalid", () => {
    for (const id of [null, undefined, 0, -1, NaN]) {
      const report = buildOperationalDiagnosticReport(snapshot, id);
      expect(report.eventScopeCompanyId).toBeNull();
      expect(report.recentEvents).toEqual([]);
    }
    expect(buildOperationalDiagnosticReport(snapshot, 8).recentEvents).toHaveLength(1);
    expect(buildOperationalDiagnosticReport(snapshot, 999).recentEvents).toEqual([]);
  });

  it("bounds the recent-event export", () => {
    const report = buildOperationalDiagnosticReport(
      { ...snapshot, events: { ...snapshot.events, recent: Array(60).fill(event) } },
      7
    );
    expect(report.recentEvents).toHaveLength(50);
  });
});
