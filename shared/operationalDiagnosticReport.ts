/** Portable, company-filtered incident evidence with explicitly process-wide metrics. */
export interface OperationalDiagnosticReport {
  schemaVersion: 1;
  scope: "current-process";
  eventScopeCompanyId: number | null;
  generatedAt: string;
  buildVersion: string;
  status: "ok" | "degraded" | "critical";
  summary: {
    uptimeSeconds: number;
    serverErrorPercent: number;
    slowRequestPercent: number;
    activeRequests: number;
    databasePoolWaiting: number;
    databasePoolUtilizationPercent: number | null;
    heapUsedMb: number;
    recentCriticalEvents: number;
  };
  alerts: {
    code: string;
    status: "degraded" | "critical";
    value: number;
    threshold: number;
    unit: string;
  }[];
  recentEvents: {
    category: "error" | "bandwidth" | "integrity";
    code: string;
    severity: "info" | "warning" | "critical";
    timestamp: string;
    companyId?: number;
    status?: number;
    durationMs?: number;
    requestId?: string;
  }[];
  /** Errors this company's users were shown most, since the server started. Names and numbers are masked. */
  frequentErrors: {
    status: number;
    message: string;
    count: number;
    lastSeenAt: string;
  }[];
}
