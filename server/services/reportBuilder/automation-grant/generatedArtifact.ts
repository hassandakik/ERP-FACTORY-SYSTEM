import { createHash } from "node:crypto";
import type { WorksheetPlan } from "@shared/reportBuilder/worksheetLayout";
import { REPORT_OUTPUT_LIMITS as L } from "@shared/reportBuilder/generationCommands";
import { TemplateError } from "../templateAccess";
import { renderFormattedWorkbook } from "./formattedWorkbook";
import type { PrivateLayoutArtifact } from "./importedStyleSource";
export const XLSX_CONTENT_TYPE = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";
export interface ReportPrivateStore {
  get(input: { companyId: number; key: string; maxBytes: number }): Promise<Buffer>;
  putNew(input: { companyId: number; key: string; bytes: Buffer; sha256: string; contentType: string }): Promise<void>;
}
export const artifactDigest = (bytes: Buffer) => createHash("sha256").update(bytes).digest("hex");
export function verifyArtifactBytes(bytes: Buffer, expected: { sizeBytes: number; sha256: string }): Buffer {
  if (
    !Buffer.isBuffer(bytes) ||
    bytes.length < 1 ||
    bytes.length > L.bytes ||
    bytes.length !== expected.sizeBytes ||
    !/^[a-f0-9]{64}$/.test(expected.sha256) ||
    artifactDigest(bytes) !== expected.sha256
  )
    throw new TemplateError("NOT_READY", "Private report artifact integrity check failed");
  return bytes;
}
export async function renderReportArtifact(plan: WorksheetPlan, layout?: PrivateLayoutArtifact) {
  // One renderer for both native and imported templates. Preview and download
  // use the resulting exact bytes, never a separately regenerated workbook.
  const output = await renderFormattedWorkbook(plan, layout);
  verifyArtifactBytes(output.bytes, { sizeBytes: output.bytes.length, sha256: output.sha256 });
  return output;
}
export function generatedStorageKey(companyId: number, runId: string, artifactId: string): string {
  return "reports/" + companyId + "/runs/" + runId + "/" + artifactId + ".xlsx";
}
