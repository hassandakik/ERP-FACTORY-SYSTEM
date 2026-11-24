import { randomUUID } from "node:crypto";
import {
  generateReportSchema,
  REPORT_OUTPUT_LIMITS as L,
  type ReportGenerationResult,
  type ReportGenerationIssue,
} from "@shared/reportBuilder/generationCommands";
import { ReportSourceError } from "@shared/reportBuilder/dataSources";
import { WorksheetLayoutError } from "@shared/reportBuilder/worksheetLayout";
import type { ReportSnapshot } from "@shared/reportBuilder/snapshot";
import { parseCommand, TemplateError } from "./templateAccess";
import { loadRunTemplate, recheckRunTemplate, type ReportRunGrant, type InternalGenerateCommand } from "./runAccess";
import { captureReportSnapshot } from "./reportSnapshot";
import { templateReadinessIssues } from "./templateValidation";
import { planReportWorksheets } from "./worksheetPlanner";
import {
  generatedStorageKey,
  renderReportArtifact,
  verifyArtifactBytes,
  XLSX_CONTENT_TYPE,
  type ReportPrivateStore,
} from "./generatedArtifact";
import { validateReportOutput } from "./reportQualityGate";
import type { QualityEvidence } from "@shared/reportBuilder/quality";
import { startReportRun, finishReportRun } from "./runRepository";
import { reportDateAt } from "./snapshotProvenance";
import { renewScheduledClaim, type ScheduledClaim } from "./scheduledRunQueue";
const isDenied = (error: unknown) =>
  (error instanceof TemplateError || error instanceof ReportSourceError) && error.code === "FORBIDDEN";
const issue = (code: string, severity: "warning" | "error" = "error"): ReportGenerationIssue => ({ code, severity });
function safeIssue(error: unknown): ReportGenerationIssue {
  return issue(
    error instanceof TemplateError || error instanceof ReportSourceError || error instanceof WorksheetLayoutError
      ? error.code
      : "GENERATION_FAILED"
  );
}
export async function generateReport(
  input: unknown,
  grant: ReportRunGrant,
  store: ReportPrivateStore,
  options: { signal?: AbortSignal } = {}
): Promise<ReportGenerationResult> {
  const command = parseCommand(generateReportSchema, input);
  return generateInternal(command, grant, store, options) as Promise<ReportGenerationResult>;
}
export async function generateClaimedReport(
  command: InternalGenerateCommand,
  claim: ScheduledClaim,
  grant: ReportRunGrant,
  store: ReportPrivateStore,
  options: { signal?: AbortSignal } = {}
) {
  if (command.mode !== "scheduled") throw new TemplateError("INVALID_REQUEST", "Scheduled command required");
  return generateInternal(command, grant, store, options, claim);
}
async function generateInternal(
  command: InternalGenerateCommand,
  grant: ReportRunGrant,
  store: ReportPrivateStore,
  options: { signal?: AbortSignal },
  claim?: ScheduledClaim
): Promise<Omit<ReportGenerationResult, "mode"> & { mode: InternalGenerateCommand["mode"] }> {
  if (!store || typeof store.get !== "function" || typeof store.putNew !== "function")
    throw new TemplateError("NOT_READY", "Private report storage unavailable");
  const original = await loadRunTemplate(command, grant);
  const { context, definition, definitionSha256, request } = original;
  if (command.reportingDate > reportDateAt(new Date().toISOString(), command.timezone))
    throw new TemplateError("INVALID_REQUEST", "Future reporting date");
  const companyIds = [...new Set(request?.datasets.flatMap((d) => d.request.companyIds) ?? [])].sort((a, b) => a - b);
  const runId = claim?.runId ?? randomUUID();
  if (claim) {
    const row = await renewScheduledClaim(context, command, claim);
    if (
      row.snapshotMetadata.definitionSha256 !== definitionSha256 ||
      JSON.stringify(row.snapshotMetadata.companyIds) !== JSON.stringify(companyIds)
    )
      throw new TemplateError("FORBIDDEN", "Scheduled definition or scope changed");
  } else {
    if (command.mode === "scheduled") throw new TemplateError("INVALID_REQUEST", "Scheduled claim required");
    await startReportRun(context, { ...command, mode: command.mode }, runId, definitionSha256, companyIds);
  }
  let snapshot: ReportSnapshot | null = null;
  let issues: ReportGenerationIssue[];
  let state: ReportGenerationResult["state"] = "blocked";
  let artifact: Parameters<typeof finishReportRun>[0]["artifact"];
  let quality: QualityEvidence | null = null;
  const checkpoint = () => {
    if (options.signal?.aborted) throw new ReportSourceError("CANCELLED", "Report generation cancelled");
  };
  const heartbeat = async () => {
    checkpoint();
    if (claim) await renewScheduledClaim(context, command, claim);
  };
  try {
    await heartbeat();
    const readiness = templateReadinessIssues(definition);
    issues =
      readiness.length > 128 ? [issue("QUALITY_ISSUE_LIMIT")] : readiness.map((i) => ({ ...i, severity: "error" }));
    if (command.mode !== "preview" && typeof grant.validateGenerated !== "function")
      issues.push(issue("VALIDATION_GATE_UNAVAILABLE"));
    if (!issues.length) {
      snapshot = request ? await captureReportSnapshot(request, grant, options) : null;
      await heartbeat();
      const plan = planReportWorksheets(definition, snapshot);
      const layout = original.layout;
      if (layout && layout.storageKey !== "reports/" + context.companyId + "/templates/" + layout.id + ".xlsx")
        throw new TemplateError("NOT_READY", "Unexpected layout storage key");
      const privateLayout = layout
        ? {
            bytes: verifyArtifactBytes(
              await store.get({ companyId: context.companyId, key: layout.storageKey, maxBytes: L.bytes }),
              layout
            ),
            sha256: layout.sha256,
          }
        : undefined;
      const output = await renderReportArtifact(plan, privateLayout);
      await heartbeat();
      const internal = validateReportOutput({
        definition,
        snapshot,
        plan,
        bytes: output.bytes,
        sha256: output.sha256,
        reportingDate: command.reportingDate,
        timezone: command.timezone,
      });
      issues = internal.issues;
      quality = internal.evidence;
      if (internal.ok && command.mode !== "preview") {
        const verdict = await grant.validateGenerated!({
          command: structuredClone(command),
          snapshot,
          plan,
          bytes: Buffer.from(output.bytes),
          sha256: output.sha256,
        });
        if (!verdict || !Array.isArray(verdict.issues) || verdict.issues.length + issues.length > 128)
          throw new TemplateError("NOT_READY", "Validation response invalid");
        issues.push(
          ...verdict.issues.map((i) => {
            if (!/^[A-Z0-9_]{1,80}$/.test(i.code) || !["warning", "error"].includes(i.severity))
              throw new TemplateError("NOT_READY", "Validation response invalid");
            return { code: i.code, severity: i.severity };
          })
        );
        if (verdict.ok !== true && !issues.some((i) => i.severity === "error")) issues.push(issue("VALIDATION_FAILED"));
      }
      if (quality) quality = { ...quality, warningCount: issues.filter((i) => i.severity === "warning").length };
      if (command.mode === "scheduled" && quality?.warningCount) issues.push(issue("AUTOMATION_WARNINGS_BLOCKED"));
      if (command.mode === "preview") issues.push(issue("PREVIEW_NOT_APPROVED_FOR_DELIVERY", "warning"));
      if (issues.some((i) => i.severity === "error")) quality = null;
      if (quality && !issues.some((i) => i.severity === "error")) {
        await heartbeat();
        await recheckRunTemplate(command, grant, original);
        const id = randomUUID(),
          storageKey = generatedStorageKey(context.companyId, runId, id);
        const expiresAt = new Date(
          Date.now() +
            (command.mode === "preview" ? L.previewHours * 3600000 : original.template.retentionDays * 86400000)
        );
        await store.putNew({
          companyId: context.companyId,
          key: storageKey,
          bytes: Buffer.from(output.bytes),
          sha256: output.sha256,
          contentType: XLSX_CONTENT_TYPE,
        });
        await heartbeat();
        await recheckRunTemplate(command, grant, original);
        artifact = {
          companyId: context.companyId,
          id,
          kind: "generated",
          storageKey,
          filename: "report-" + command.reportingDate + ".xlsx",
          sizeBytes: output.bytes.length,
          sha256: output.sha256,
          createdBy: context.actorId,
          expiresAt,
        };
        state = command.mode !== "preview" ? "validated" : "blocked";
      }
    }
  } catch (error) {
    artifact = undefined;
    quality = null;
    issues = [safeIssue(error)];
    state = "failed";
    if (isDenied(error)) {
      // Do not reveal any captured data or details after permission loss.
      await finishReportRun({
        context,
        command,
        runId,
        definitionSha256,
        companyIds,
        snapshot: null,
        issues,
        state,
        claim,
      });
      throw error;
    }
  }
  await finishReportRun({
    context,
    command,
    runId,
    definitionSha256,
    companyIds,
    snapshot,
    issues,
    state,
    artifact,
    claim,
    quality: artifact ? quality : null,
  });
  return {
    runId,
    templateId: command.templateId,
    versionId: command.versionId,
    mode: command.mode,
    state,
    previewReady: command.mode === "preview" && !!artifact,
    artifactSha256: artifact?.sha256 ?? null,
    reportingDate: command.reportingDate,
    timezone: command.timezone,
    issues,
    quality: artifact ? quality : null,
  };
}
