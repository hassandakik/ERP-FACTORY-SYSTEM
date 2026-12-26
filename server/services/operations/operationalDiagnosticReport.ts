import type { OperationalDiagnosticReport } from "@shared/operationalDiagnosticReport";
import { frequentErrors } from "../../lib/refusedRequests";
import type { getOperationalHealthSnapshot } from "./operationalHealthService";

type Snapshot = Pick<
  ReturnType<typeof getOperationalHealthSnapshot>,
  "status" | "generatedAt" | "buildVersion" | "summary" | "alerts" | "events"
>;

function portableRequestId(requestId: string | undefined): string | undefined {
  // Incoming request IDs can be client supplied. Retain only UUID-shaped correlation IDs.
  return requestId && /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i.test(requestId)
    ? requestId
    : undefined;
}

function portableBuildVersion(version: string): string {
  return /^[a-f0-9]{7,40}$/i.test(version) || version === "dev" ? version : "unknown";
}

function reportEvents(snapshot: Snapshot, companyId: number | null): OperationalDiagnosticReport["recentEvents"] {
  if (companyId === null) return [];
  return snapshot.events.recent
    .filter((event) => event.companyId === companyId)
    .slice(0, 50)
    .map((event) => ({
      category: event.category,
      code: event.code,
      severity: event.severity,
      timestamp: event.timestamp,
      companyId: event.companyId,
      status: event.status,
      durationMs: event.durationMs,
      requestId: portableRequestId(event.requestId),
    }));
}

/** Stable, deliberately narrow support export; not a substitute for persistent logs. */
export function buildOperationalDiagnosticReport(
  snapshot: Snapshot,
  selectedCompanyId: number | null | undefined
): OperationalDiagnosticReport {
  const companyId =
    typeof selectedCompanyId === "number" && Number.isSafeInteger(selectedCompanyId) && selectedCompanyId > 0
      ? selectedCompanyId
      : null;
  const summary = snapshot.summary;
  return {
    schemaVersion: 1,
    scope: "current-process",
    eventScopeCompanyId: companyId,
    generatedAt: snapshot.generatedAt,
    buildVersion: portableBuildVersion(snapshot.buildVersion),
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
    recentEvents: reportEvents(snapshot, companyId),
    frequentErrors: frequentErrors(companyId),
  };
}
