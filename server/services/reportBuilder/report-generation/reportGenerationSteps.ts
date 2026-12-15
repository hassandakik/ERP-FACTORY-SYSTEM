// Extracted from ./reportGeneration.ts
import {
  REPORT_OUTPUT_LIMITS as L,
  type ReportGenerationResult,
  type ReportGenerationIssue,
} from "@shared/reportBuilder/generationCommands";
import type { WorksheetPlan } from "@shared/reportBuilder/worksheetLayout";
import type { ReportSnapshot } from "@shared/reportBuilder/snapshot";
import type { QualityEvidence } from "@shared/reportBuilder/quality";
import { TemplateError } from "../templateAccess";
import type { loadRunTemplate, ReportRunGrant, InternalGenerateCommand } from "../automation-grant/runAccess";
import { templateReadinessIssues } from "../financial-amounts/templateValidation";
import {
  verifyArtifactBytes,
  type renderReportArtifact,
  type ReportPrivateStore,
} from "../automation-grant/generatedArtifact";
import type { finishReportRun } from "./runRepository";
import type { ScheduledClaim } from "../automation-grant/scheduledRunQueue";

export type GenerationOptions = { signal?: AbortSignal };
export type RenderedReport = Awaited<ReturnType<typeof renderReportArtifact>>;

/** One generation attempt: the loaded template, its run identity and shared callbacks. */
export interface GenerationRun {
  command: InternalGenerateCommand;
  grant: ReportRunGrant;
  store: ReportPrivateStore;
  options: GenerationOptions;
  claim?: ScheduledClaim;
  original: Awaited<ReturnType<typeof loadRunTemplate>>;
  runId: string;
  companyIds: number[];
  heartbeat: () => Promise<void>;
}

/** Mutable outcome so a failure still records what was captured before it. */
export interface GenerationOutcome {
  snapshot: ReportSnapshot | null;
  issues: ReportGenerationIssue[];
  state: ReportGenerationResult["state"];
  artifact: Parameters<typeof finishReportRun>[0]["artifact"];
  quality: QualityEvidence | null;
}

export const MAX_ISSUES = 128;
export const issue = (code: string, severity: "warning" | "error" = "error"): ReportGenerationIssue => ({
  code,
  severity,
});
export const hasErrorIssue = (issues: readonly ReportGenerationIssue[]) => issues.some((i) => i.severity === "error");

export function readinessIssues(run: GenerationRun): ReportGenerationIssue[] {
  const readiness = templateReadinessIssues(run.original.definition);
  const issues: ReportGenerationIssue[] =
    readiness.length > MAX_ISSUES
      ? [issue("QUALITY_ISSUE_LIMIT")]
      : readiness.map((i) => ({ ...i, severity: "error" }));
  if (run.command.mode !== "preview" && typeof run.grant.validateGenerated !== "function")
    issues.push(issue("VALIDATION_GATE_UNAVAILABLE"));
  return issues;
}

export async function loadPrivateLayout(run: GenerationRun): Promise<Parameters<typeof renderReportArtifact>[1]> {
  const { context, layout } = run.original;
  if (!layout) return undefined;
  if (layout.storageKey !== "reports/" + context.companyId + "/templates/" + layout.id + ".xlsx")
    throw new TemplateError("NOT_READY", "Unexpected layout storage key");
  const stored = await run.store.get({ companyId: context.companyId, key: layout.storageKey, maxBytes: L.bytes });
  return { bytes: verifyArtifactBytes(stored, layout), sha256: layout.sha256 };
}

function verdictIssue(i: ReportGenerationIssue): ReportGenerationIssue {
  if (!/^[A-Z0-9_]{1,80}$/.test(i.code) || !["warning", "error"].includes(i.severity))
    throw new TemplateError("NOT_READY", "Validation response invalid");
  return { code: i.code, severity: i.severity };
}

/** The server-owned validation gate; its issues join the internal quality issues. */
export async function applyValidationVerdict(
  run: GenerationRun,
  outcome: GenerationOutcome,
  plan: WorksheetPlan,
  output: RenderedReport
): Promise<void> {
  if (!run.grant.validateGenerated) throw new Error("Expected report validation gate to be defined");
  const verdict = await run.grant.validateGenerated({
    command: structuredClone(run.command),
    snapshot: outcome.snapshot,
    plan,
    bytes: Buffer.from(output.bytes),
    sha256: output.sha256,
  });
  if (!verdict || !Array.isArray(verdict.issues) || verdict.issues.length + outcome.issues.length > MAX_ISSUES)
    throw new TemplateError("NOT_READY", "Validation response invalid");
  outcome.issues.push(...verdict.issues.map(verdictIssue));
  if (verdict.ok !== true && !hasErrorIssue(outcome.issues)) outcome.issues.push(issue("VALIDATION_FAILED"));
}

export function settleQuality(mode: InternalGenerateCommand["mode"], outcome: GenerationOutcome): void {
  if (outcome.quality)
    outcome.quality = {
      ...outcome.quality,
      warningCount: outcome.issues.filter((i) => i.severity === "warning").length,
    };
  if (mode === "scheduled" && outcome.quality?.warningCount) outcome.issues.push(issue("AUTOMATION_WARNINGS_BLOCKED"));
  if (mode === "preview") outcome.issues.push(issue("PREVIEW_NOT_APPROVED_FOR_DELIVERY", "warning"));
  if (hasErrorIssue(outcome.issues)) outcome.quality = null;
}
