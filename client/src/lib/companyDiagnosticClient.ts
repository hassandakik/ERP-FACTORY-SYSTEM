import { downloadBlob } from "./downloadBlob";

type DiagnosticRequest = {
  endpoint: string;
  companyId: number;
  signal: AbortSignal;
  responseField: string;
  companyField: "companyId" | "eventScopeCompanyId";
};

function record(value: unknown): Record<string, unknown> | null {
  return value !== null && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;
}

/** Use the server's authenticated scope, then reject mismatched or unknown evidence before rendering it. */
export async function fetchCompanyDiagnostic<T>(request: DiagnosticRequest): Promise<T> {
  const response = await fetch(request.endpoint, {
    credentials: "include",
    cache: "no-store",
    signal: request.signal,
  });
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  const body = record(await response.json());
  const report = record(body?.[request.responseField]);
  if (!report || report.schemaVersion !== 1 || report[request.companyField] !== request.companyId) {
    throw new Error("DIAGNOSTIC_SCOPE_MISMATCH");
  }
  return report as T;
}

export function downloadDiagnosticJson(report: unknown, filename: string): void {
  downloadBlob(new Blob([JSON.stringify(report, null, 2)], { type: "application/json" }), filename);
}
