import { and, eq } from "drizzle-orm";
import { db, type DbTransaction } from "../../../db";
import { reportRuns, reportArtifacts, reportRunSources, reportRunValidations, reportAuditEvents } from "@shared/schema";
import type { GenerateReportCommand, ReportGenerationIssue } from "@shared/reportBuilder/generationCommands";
import type { ReportSnapshot } from "@shared/reportBuilder/snapshot";
import type { TemplateContext } from "../templateAccess";
import { TemplateError } from "../templateAccess";
import { TemplateRepository, readDefinition } from "../automation-grant/templateRepository";
import { sha256 } from "../automation-grant/snapshotProvenance";
import { assertScheduledClaim, type ScheduledClaim } from "../automation-grant/scheduledRunQueue";
import type { InternalGenerateCommand } from "../automation-grant/runAccess";
import { qualityMatches, type QualityEvidence } from "@shared/reportBuilder/quality";
type Artifact = typeof reportArtifacts.$inferInsert;
export async function startReportRun(
  context: TemplateContext,
  command: GenerateReportCommand,
  runId: string,
  definitionSha256: string,
  companyIds: number[]
) {
  await db.transaction(async (tx) => {
    const repo = new TemplateRepository(tx, context);
    const template = await repo.getTemplate(command.templateId, true);
    const version = await repo.getVersion(template.id, command.versionId);
    if (
      template.archived ||
      sha256(JSON.stringify(readDefinition(version))) !== definitionSha256 ||
      (command.mode === "manual" && version.state !== "published")
    )
      throw new TemplateError("CONFLICT", "Report template changed");
    await tx.insert(reportRuns).values({
      companyId: context.companyId,
      id: runId,
      templateId: command.templateId,
      versionId: command.versionId,
      mode: command.mode,
      state: "running",
      principalUserId: context.actorId,
      cutoffAt: new Date(),
      timezone: command.timezone,
      snapshotMetadata: { reportingDate: command.reportingDate, definitionSha256, companyIds },
    });
    if (companyIds.length)
      await tx.insert(reportRunSources).values(
        companyIds.map((sourceCompanyId) => ({
          companyId: context.companyId,
          runId,
          sourceCompanyId,
          sourceMetadata: {},
        }))
      );
    await tx.insert(reportAuditEvents).values({
      companyId: context.companyId,
      entityType: "report-run",
      entityId: runId,
      action: "generation-started",
      actorId: context.actorId,
      metadata: { mode: command.mode, versionId: command.versionId },
    });
  });
}
export interface ReportRunCompletion {
  context: TemplateContext;
  command: InternalGenerateCommand;
  runId: string;
  definitionSha256: string;
  companyIds: number[];
  snapshot: ReportSnapshot | null;
  issues: readonly ReportGenerationIssue[];
  state: "blocked" | "failed" | "validated";
  artifact?: Artifact;
  claim?: ScheduledClaim;
  quality?: QualityEvidence | null;
}
type ClaimedRun = Awaited<ReturnType<typeof assertScheduledClaim>>;
const hasErrorIssue = (issues: readonly ReportGenerationIssue[]) => issues.some((i) => i.severity === "error");

function assertScheduledClaimMatches(command: InternalGenerateCommand, runId: string, claim?: ScheduledClaim): void {
  if ((command.mode === "scheduled") !== !!claim || (claim && claim.runId !== runId))
    throw new TemplateError("CONFLICT", "Scheduled claim required");
}

/** A validated run carries an artifact and no errors; a non-preview artifact implies validation. */
function assertCompletionContract(input: ReportRunCompletion): void {
  const { command, runId, issues, state, artifact, claim } = input;
  assertScheduledClaimMatches(command, runId, claim);
  if (
    (state === "validated" && (command.mode === "preview" || !artifact || hasErrorIssue(issues))) ||
    (artifact && command.mode !== "preview" && state !== "validated")
  )
    throw new TemplateError("NOT_READY", "Invalid report completion");
}

function assertQualityEvidence(input: ReportRunCompletion): void {
  const { definitionSha256, snapshot, issues, artifact, quality } = input;
  if (!artifact) return;
  if (
    !qualityMatches(
      { quality, definitionSha256, artifactSha256: artifact.sha256, capture: snapshot?.metadata ?? null },
      artifact.sha256
    ) ||
    hasErrorIssue(issues)
  )
    throw new TemplateError("NOT_READY", "Mandatory report quality evidence unavailable");
}

/** An artifact is only stored against the unchanged, still-eligible template version. */
async function assertArtifactTemplateUnchanged(tx: DbTransaction, input: ReportRunCompletion): Promise<void> {
  const { context, command, definitionSha256, artifact } = input;
  const repo = new TemplateRepository(tx, context);
  const template = await repo.getTemplate(command.templateId, true);
  const version = await repo.getVersion(template.id, command.versionId);
  if (
    artifact &&
    (template.archived ||
      sha256(JSON.stringify(readDefinition(version))) !== definitionSha256 ||
      (command.mode !== "preview" && version.state !== "published"))
  )
    throw new TemplateError("CONFLICT", "Report template changed");
}

function completionMetadata(input: ReportRunCompletion, claimed: ClaimedRun | undefined) {
  const { command, definitionSha256, companyIds, snapshot, artifact, quality } = input;
  return {
    ...(claimed?.snapshotMetadata ?? {}),
    reportingDate: command.reportingDate,
    definitionSha256,
    companyIds,
    artifactSha256: artifact?.sha256 ?? null,
    previewReady: command.mode === "preview" && !!artifact,
    capture: snapshot?.metadata ?? null,
    quality: artifact ? quality : null,
  };
}

async function markRunFinished(
  tx: DbTransaction,
  input: ReportRunCompletion,
  metadata: ReturnType<typeof completionMetadata>
): Promise<void> {
  const { context, command, runId, snapshot, state, artifact, claim } = input;
  const [updated] = await tx
    .update(reportRuns)
    .set({
      state,
      artifactId: artifact?.id ?? null,
      finishedAt: new Date(),
      snapshotMetadata: metadata,
      claimToken: null,
      claimExpiresAt: null,
      ...(snapshot ? { cutoffAt: new Date(snapshot.metadata.capturedAt) } : {}),
    })
    .where(
      and(
        eq(reportRuns.companyId, context.companyId),
        eq(reportRuns.id, runId),
        eq(reportRuns.state, "running"),
        eq(reportRuns.principalUserId, context.actorId),
        claim ? eq(reportRuns.claimToken, claim.token) : eq(reportRuns.mode, command.mode)
      )
    )
    .returning({ id: reportRuns.id });
  if (!updated) throw new TemplateError("CONFLICT", "Report run already completed");
}

async function recordRunValidations(tx: DbTransaction, input: ReportRunCompletion): Promise<void> {
  const { context, runId, issues, artifact, quality } = input;
  if (issues.length)
    await tx.insert(reportRunValidations).values(
      issues.map((i) => ({
        companyId: context.companyId,
        runId,
        code: i.code,
        severity: i.severity,
        worksheetKey: i.sheetKey ?? null,
        details: { sectionKey: i.sectionKey ?? null, bindingKey: i.bindingKey ?? null },
      }))
    );
  if (artifact && quality)
    await tx.insert(reportRunValidations).values({
      companyId: context.companyId,
      runId,
      code: "QUALITY_GATE_PASSED",
      severity: "pass",
      details: {
        version: quality.version,
        checkedCells: quality.checkedCells,
        checkedDatasets: quality.checkedDatasets,
        warningCount: quality.warningCount,
      },
    });
}

async function persistRunCompletion(tx: DbTransaction, input: ReportRunCompletion): Promise<void> {
  const { context, command, runId, issues, state, artifact, claim } = input;
  const claimed = claim ? await assertScheduledClaim(tx, context, command, claim) : undefined;
  await assertArtifactTemplateUnchanged(tx, input);
  if (artifact) await tx.insert(reportArtifacts).values(artifact);
  await markRunFinished(tx, input, completionMetadata(input, claimed));
  await recordRunValidations(tx, input);
  await tx.insert(reportAuditEvents).values({
    companyId: context.companyId,
    entityType: "report-run",
    entityId: runId,
    action: "generation-" + state,
    actorId: context.actorId,
    metadata: { artifactId: artifact?.id ?? null, issueCount: issues.length },
  });
}

export async function finishReportRun(input: ReportRunCompletion) {
  assertCompletionContract(input);
  assertQualityEvidence(input);
  await db.transaction((tx) => persistRunCompletion(tx, input));
}
