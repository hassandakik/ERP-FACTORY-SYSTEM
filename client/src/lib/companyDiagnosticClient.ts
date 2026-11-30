import { downloadBlob } from "./downloadBlob";

/** Error code: the diagnostic request failed; the HTTP status is on `status`. */
export const DIAGNOSTIC_REQUEST_FAILED = "DIAGNOSTIC_REQUEST_FAILED" as const;
/** Error code: the evidence does not belong to the requested company or scope. */
export const DIAGNOSTIC_SCOPE_MISMATCH = "DIAGNOSTIC_SCOPE_MISMATCH" as const;

/** Export filename for one company's diagnostic evidence. */
export function companyDiagnosticFilename(kind: string, companyId: number): string {
  return [kind, "company", companyId].join("-") + ".json";
}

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
  if (!response.ok) throw Object.assign(new Error(DIAGNOSTIC_REQUEST_FAILED), { status: response.status });
  const body = record(await response.json());
  const report = record(body?.[request.responseField]);
  if (!report || report.schemaVersion !== 1 || report[request.companyField] !== request.companyId) {
    throw new Error(DIAGNOSTIC_SCOPE_MISMATCH);
  }
  return report as T;
}

export function downloadDiagnosticJson(report: unknown, filename: string): void {
  downloadBlob(new Blob([JSON.stringify(report, null, 2)], { type: "application/json" }), filename);
}
