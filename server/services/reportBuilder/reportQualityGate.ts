import type { TemplateDefinition } from "@shared/reportBuilder/templateDefinition";
import type { ReportSnapshot } from "@shared/reportBuilder/snapshot";
import type { WorksheetPlan } from "@shared/reportBuilder/worksheetLayout";
import type { ReportGenerationIssue } from "@shared/reportBuilder/generationCommands";
import { REPORT_QUALITY_VERSION, qualityEvidenceSchema, type QualityEvidence } from "@shared/reportBuilder/quality";
import { artifactDigest } from "./generatedArtifact";
import { sha256 } from "./snapshotProvenance";
import { verifyGeneratedWorkbook } from "./qualityWorkbook";
import { reconcilePlan } from "./qualityReconciliation";
export interface QualityVerdict {
  ok: boolean;
  issues: ReportGenerationIssue[];
  evidence: QualityEvidence | null;
}
export function validateReportOutput(input: {
  definition: TemplateDefinition;
  snapshot: ReportSnapshot | null;
  plan: WorksheetPlan;
  bytes: Buffer;
  sha256: string;
  reportingDate: string;
  timezone: string;
}): QualityVerdict {
  const { definition, snapshot, plan, bytes } = input;
  const issues: ReportGenerationIssue[] = [];
  let checkedCells = 0;
  if (
    snapshot &&
    (snapshot.metadata.reportingDate !== input.reportingDate || snapshot.metadata.timezone !== input.timezone)
  )
    issues.push({ code: "QUALITY_PERIOD_MISMATCH", severity: "error" });
  try {
    issues.push(...reconcilePlan(definition, snapshot, plan));
  } catch {
    issues.push({ code: "QUALITY_RECONCILIATION_FAILED", severity: "error" });
  }
  try {
    if (artifactDigest(bytes) !== input.sha256) throw Error("Artifact digest mismatch");
    checkedCells = verifyGeneratedWorkbook(bytes, plan);
    if (checkedCells !== plan.sheets.reduce((n, s) => n + s.cells.length, 0) || checkedCells < 1)
      throw Error("Cell count mismatch");
  } catch {
    issues.push({ code: "WORKBOOK_PARITY_FAILED", severity: "error" });
  }
  if (issues.length > 128)
    return { ok: false, evidence: null, issues: [{ code: "QUALITY_ISSUE_LIMIT", severity: "error" }] };
  if (issues.some((i) => i.severity === "error")) return { ok: false, evidence: null, issues };
  const evidence = qualityEvidenceSchema.parse({
    version: REPORT_QUALITY_VERSION,
    definitionSha256: sha256(JSON.stringify(definition)),
    snapshotSha256: snapshot?.metadata.sha256 ?? null,
    artifactSha256: input.sha256,
    checkedCells,
    checkedDatasets: snapshot?.datasets.length ?? 0,
    warningCount: issues.filter((i) => i.severity === "warning").length,
  });
  return { ok: true, evidence, issues };
}
