import { apiRequest } from "@/lib/queryClient";
import { ensureCsrfToken, _CAPACITOR_API_BASE } from "@/lib/queryClientGetAppDate";
import {
  captureCompanyMutationSnapshot,
  assertCompanyMutationSnapshot,
  addCompanyMutationHeaders,
  captureCompanyReadSnapshot,
  assertCompanyReadSnapshot,
} from "@/lib/companyCacheScope";
import { REPORT_OUTPUT_LIMITS } from "@shared/reportBuilder/generationCommands";
import {
  baselineComparisonSchema,
  BASELINE_METADATA_BYTES,
  type BaselineComparisonCommand,
  type BaselineComparisonResult,
} from "@shared/reportBuilder/baselineCommands";
import { reportBuilderText } from "@/i18n/catalog/report-builder";

export type ScopeCheck = () => void;
export type ReportBuilderCall = <T>(path: string, input: unknown) => Promise<T>;

export function createScopedReportBuilderCall(companyId: number): { check: ScopeCheck; call: ReportBuilderCall } {
  const snapshot = captureCompanyReadSnapshot();
  if (snapshot.companyId !== companyId) throw Error(reportBuilderText("report-builder.companyScopeUnavailable"));
  const check = () => assertCompanyReadSnapshot(snapshot);
  async function call<T>(path: string, input: unknown): Promise<T> {
    check();
    const response = await apiRequest("POST", "/api/report-builder/" + path, { input });
    const result: unknown = await response.json();
    check();
    return result as T;
  }
  return { check, call };
}

export function createReportDownloader(check: ScopeCheck) {
  return async function download(input: { runId: string }) {
    check();
    const response = await apiRequest("POST", "/api/report-builder/runs/download", { input });
    const sha256 = response.headers.get("X-Report-Sha256") ?? "";
    const disposition = response.headers.get("Content-Disposition") ?? "";
    const filename = /filename="(report-\d{4}-\d{2}-\d{2}\.xlsx)"/.exec(disposition)?.[1] ?? "report.xlsx";
    if (!/^[a-f0-9]{64}$/.test(sha256)) throw Error(reportBuilderText("report-builder.reportChecksumUnavailable"));
    const blob = await response.blob();
    check();
    if (!blob.size || blob.size > REPORT_OUTPUT_LIMITS.bytes)
      throw Error(reportBuilderText("report-builder.reportSizeInvalid"));
    return { blob, sha256, filename };
  };
}

export function isAcceptableXlsxUpload(file: File): boolean {
  return file.name.toLowerCase().endsWith(".xlsx") && !!file.size && file.size <= REPORT_OUTPUT_LIMITS.bytes;
}

interface BinaryMutationRequest {
  check: ScopeCheck;
  scopePath: string;
  url: string;
  body: BodyInit;
  failure: string;
}

/** CSRF + company-scoped binary POST; re-asserts read and mutation scope after every await. */
export async function sendBinaryMutation({ check, scopePath, url, body, failure }: BinaryMutationRequest) {
  const mutation = captureCompanyMutationSnapshot("POST", scopePath);
  if (!mutation) throw Error(reportBuilderText("report-builder.companyMutationScopeUnavailabl"));
  const csrf = await ensureCsrfToken();
  check();
  assertCompanyMutationSnapshot(mutation);
  if (!csrf) throw Error(reportBuilderText("report-builder.csrfUnavailable"));
  const headers = new Headers({ "Content-Type": "application/octet-stream", "X-CSRF-Token": csrf });
  addCompanyMutationHeaders(headers, mutation);
  const response = await fetch(_CAPACITOR_API_BASE + url, {
    method: "POST",
    credentials: "include",
    cache: "no-store",
    headers,
    body,
    signal: AbortSignal.timeout(120000),
  });
  if (!response.ok) {
    // Keep the server's error code (for example missing private storage) so the page can explain it.
    const body: unknown = await response.json().catch(() => null);
    const code = (body as { code?: unknown } | null)?.code;
    throw Object.assign(Error(failure), typeof code === "string" ? { code } : {});
  }
  const result: unknown = await response.json();
  check();
  assertCompanyMutationSnapshot(mutation);
  return result;
}

function comparisonMatchesCommand(input: BaselineComparisonCommand, result: BaselineComparisonResult): boolean {
  return (
    result.runId === input.runId &&
    result.reportingDate === input.reportingDate &&
    result.timezone === input.timezone &&
    result.checks.length === input.checks.length
  );
}

function encodeComparisonMetadata(input: BaselineComparisonCommand) {
  const metadata = new TextEncoder().encode(JSON.stringify(baselineComparisonSchema.parse(input)));
  if (metadata.length > BASELINE_METADATA_BYTES)
    throw Error(reportBuilderText("report-builder.comparisonMetadataTooLarge"));
  const header = new Uint8Array(4);
  new DataView(header.buffer).setUint32(0, metadata.length);
  return { header, metadata };
}

export function createOriginalComparer(check: ScopeCheck) {
  return async function compareOriginal(
    input: BaselineComparisonCommand,
    file: File
  ): Promise<BaselineComparisonResult> {
    check();
    if (!isAcceptableXlsxUpload(file)) throw Error(reportBuilderText("report-builder.invalidOriginalXlsx"));
    const { header, metadata } = encodeComparisonMetadata(input);
    const path = "/api/report-builder/runs/compare-original";
    const result = (await sendBinaryMutation({
      check,
      scopePath: path,
      url: path,
      body: new Blob([header, metadata, file]),
      failure: reportBuilderText("report-builder.originalComparisonFailed"),
    })) as BaselineComparisonResult;
    if (!comparisonMatchesCommand(input, result))
      throw Error(reportBuilderText("report-builder.comparisonResponseMismatch"));
    return result;
  };
}
