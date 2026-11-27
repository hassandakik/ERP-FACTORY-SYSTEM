import type { getOperationalHealthSnapshot } from "./operationalHealthService";

type Snapshot = Pick<
  ReturnType<typeof getOperationalHealthSnapshot>,
  "status" | "generatedAt" | "buildVersion" | "summary" | "alerts" | "events"
>;

/** Stable, deliberately narrow support export; not a substitute for persistent logs. */
export function buildOperationalDiagnosticReport(snapshot: Snapshot) {
  const summary = snapshot.summary;
  return {
    schemaVersion: 1,
    scope: "current-process" as const,
    generatedAt: snapshot.generatedAt,
    buildVersion: /^[a-f0-9]{7,40}$/i.test(snapshot.buildVersion) || snapshot.buildVersion === "dev"
      ? snapshot.buildVersion
      : "unknown",
    status: snapshot.status,
    summary: {
      uptimeSeconds: summary.uptimeSeconds,
      serverErrorPercent: summary.serverErrorPercent,
      slowRequestPercent: summary.slowRequestPercent,
      activeRequests: summary.activeRequests,
      databasePoolWaiting: summary.databasePoolWaiting,
      databasePoolUtilizationPercent: summary.databasePoolUtilizationPercent,
      heapUsedMb: summary.heapUsedMb,
      recentCriticalEvents: summary.recentCriticalEvents,
    },
    alerts: snapshot.alerts.map(({ code, status, value, threshold, unit }) => ({
      code,
      status,
      value,
      threshold,
      unit,
    })),
    recentEvents: snapshot.events.recent.slice(0, 50).map((event) => ({
      category: event.category,
      code: event.code,
      severity: event.severity,
      timestamp: event.timestamp,
      companyId: event.companyId,
      status: event.status,
      durationMs: event.durationMs,
      // Incoming request IDs can be client supplied. Only retain UUID-shaped
      // correlation IDs in the portable report, never arbitrary strings.
      requestId: event.requestId && /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i.test(event.requestId)
        ? event.requestId
        : undefined,
    })),
  };
}
