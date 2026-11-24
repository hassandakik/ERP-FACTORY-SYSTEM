import { and, eq } from "drizzle-orm";
import { db } from "../../db";
import { reportRuns, reportArtifacts, reportRunSources, reportRunValidations, reportAuditEvents } from "@shared/schema";
import type { GenerateReportCommand, ReportGenerationIssue } from "@shared/reportBuilder/generationCommands";
import type { ReportSnapshot } from "@shared/reportBuilder/snapshot";
import type { TemplateContext } from "./templateAccess";
import { TemplateError } from "./templateAccess";
import { TemplateRepository, readDefinition } from "./templateRepository";
import { sha256 } from "./snapshotProvenance";
import { assertScheduledClaim, type ScheduledClaim } from "./scheduledRunQueue";
import type { InternalGenerateCommand } from "./runAccess";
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
    await tx
      .insert(reportRuns)
      .values({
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
      await tx
        .insert(reportRunSources)
        .values(
          companyIds.map((sourceCompanyId) => ({
            companyId: context.companyId,
            runId,
            sourceCompanyId,
            sourceMetadata: {},
          }))
        );
    await tx
      .insert(reportAuditEvents)
      .values({
        companyId: context.companyId,
        entityType: "report-run",
        entityId: runId,
        action: "generation-started",
        actorId: context.actorId,
        metadata: { mode: command.mode, versionId: command.versionId },
      });
  });
}
export async function finishReportRun(input: {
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
}) {
  const { context, command, runId, definitionSha256, companyIds, snapshot, issues, state, artifact, claim, quality } =
    input;
  if ((command.mode === "scheduled") !== !!claim || (claim && claim.runId !== runId))
    throw new TemplateError("CONFLICT", "Scheduled claim required");
  if (
    (state === "validated" &&
      (command.mode === "preview" || !artifact || issues.some((i) => i.severity === "error"))) ||
    (artifact && command.mode !== "preview" && state !== "validated")
  )
    throw new TemplateError("NOT_READY", "Invalid report completion");
  if (
    artifact &&
    (!qualityMatches(
      { quality, definitionSha256, artifactSha256: artifact.sha256, capture: snapshot?.metadata ?? null },
      artifact.sha256
    ) ||
      issues.some((i) => i.severity === "error"))
  )
    throw new TemplateError("NOT_READY", "Mandatory report quality evidence unavailable");
  await db.transaction(async (tx) => {
    const claimed = claim ? await assertScheduledClaim(tx, context, command, claim) : undefined;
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
    if (artifact) await tx.insert(reportArtifacts).values(artifact);
    const metadata = {
      ...(claimed?.snapshotMetadata ?? {}),
      reportingDate: command.reportingDate,
      definitionSha256,
      companyIds,
      artifactSha256: artifact?.sha256 ?? null,
      previewReady: command.mode === "preview" && !!artifact,
      capture: snapshot?.metadata ?? null,
      quality: artifact ? quality : null,
    };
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
    if (issues.length)
      await tx
        .insert(reportRunValidations)
        .values(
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
      await tx
        .insert(reportRunValidations)
        .values({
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
    await tx
      .insert(reportAuditEvents)
      .values({
        companyId: context.companyId,
        entityType: "report-run",
        entityId: runId,
        action: "generation-" + state,
        actorId: context.actorId,
        metadata: { artifactId: artifact?.id ?? null, issueCount: issues.length },
      });
  });
}
