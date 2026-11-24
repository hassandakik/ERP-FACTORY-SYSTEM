import { and, eq } from "drizzle-orm";
import { db } from "../../db";
import { reportArtifacts, reportRuns } from "@shared/schema";
import { compileTemplateSnapshot } from "@shared/reportBuilder/templateDefinition";
import type { GenerateReportCommand } from "@shared/reportBuilder/generationCommands";
import {
  authorizeDefinition,
  templateContext,
  TemplateError,
  type TemplateGrant,
  type TemplateContext,
  assertManualInputsOwnedBy,
} from "./templateAccess";
import { TemplateRepository, readDefinition } from "./templateRepository";
import { authorizeReportSource, type ReportSourceGrant } from "./sourceEngine";
import { sha256 } from "./snapshotProvenance";
import { qualityMatches } from "@shared/reportBuilder/quality";
import type { ReportSnapshot } from "@shared/reportBuilder/snapshot";
import type { WorksheetPlan } from "@shared/reportBuilder/worksheetLayout";
import type { ReportGenerationIssue } from "@shared/reportBuilder/generationCommands";
export type RunMode = "preview" | "manual" | "scheduled";
export type InternalGenerateCommand = Omit<GenerateReportCommand, "mode"> & { mode: RunMode };
export interface ReportRunGrant extends TemplateGrant, ReportSourceGrant {
  canGenerate(companyId: number, templateId: string, mode: RunMode): Promise<boolean>;
  canReadRun(companyId: number, runId: string): Promise<boolean>;
  canExecuteSchedule?(companyId: number, templateId: string, scheduleId: string): Promise<boolean>;
  canDownloadRun(companyId: number, runId: string): Promise<boolean>;
  // Phase 23 supplies the full independent validation policy. Missing gate blocks
  // manual generation. Preview is NEVER eligible for delivery, even if valid.
  validateGenerated?(input: {
    command: InternalGenerateCommand;
    snapshot: ReportSnapshot | null;
    plan: WorksheetPlan;
    bytes: Buffer;
    sha256: string;
  }): Promise<{ ok: boolean; issues: ReportGenerationIssue[] }>;
}
export async function loadRunTemplate(
  command: InternalGenerateCommand,
  grant: ReportRunGrant,
  options: { archiveRead?: boolean } = {}
) {
  const context = await templateContext(grant, "read", command.templateId);
  if (
    typeof grant.canGenerate !== "function" ||
    (await grant.canGenerate(context.companyId, command.templateId, command.mode)) !== true
  )
    throw new TemplateError("FORBIDDEN", "Report generation permission denied");
  const loaded = await db.transaction(
    async (tx) => {
      const repo = new TemplateRepository(tx, context);
      const template = await repo.getTemplate(command.templateId);
      if (template.archived && !options.archiveRead)
        throw new TemplateError("ARCHIVED", "Archived template cannot generate");
      const version = await repo.getVersion(template.id, command.versionId);
      if (command.mode !== "preview" && version.state !== "published")
        throw new TemplateError("NOT_READY", "Manual generation requires published template");
      const definition = readDefinition(version);
      assertManualInputsOwnedBy(definition, template.id);
      await authorizeDefinition(context, definition);
      await repo.validateArtifact(definition, version.sourceArtifactId);
      const [layout] = version.sourceArtifactId
        ? await tx
            .select()
            .from(reportArtifacts)
            .where(
              and(eq(reportArtifacts.companyId, context.companyId), eq(reportArtifacts.id, version.sourceArtifactId))
            )
            .limit(1)
        : [];
      return { template, version, definition, layout };
    },
    { isolationLevel: "repeatable read", accessMode: "read only" }
  );
  const request = compileTemplateSnapshot(loaded.definition, command.reportingDate, command.timezone);
  for (const dataset of request?.datasets ?? []) await authorizeReportSource(dataset.request, grant);
  return { ...loaded, context, request, definitionSha256: sha256(JSON.stringify(loaded.definition)) };
}
export async function recheckRunTemplate(
  command: InternalGenerateCommand,
  grant: ReportRunGrant,
  original: Awaited<ReturnType<typeof loadRunTemplate>>
) {
  const fresh = await loadRunTemplate(command, grant);
  if (
    fresh.context.companyId !== original.context.companyId ||
    fresh.context.actorId !== original.context.actorId ||
    fresh.definitionSha256 !== original.definitionSha256 ||
    fresh.version.sourceArtifactId !== original.version.sourceArtifactId ||
    fresh.layout?.sha256 !== original.layout?.sha256
  )
    throw new TemplateError("FORBIDDEN", "Report scope or template changed");
  return fresh;
}
export async function loadReadableRun(runId: string, grant: ReportRunGrant, download: boolean) {
  // Obtain owner context without a caller-provided company ID.
  const { getDatabaseScopeRuntimeContext } = await import("../security/databaseScopeRuntimeContext");
  const scope = getDatabaseScopeRuntimeContext();
  if (
    !scope ||
    scope.kind !== "tenant" ||
    !grant ||
    typeof grant.canReadRun !== "function" ||
    (await grant.canReadRun(scope.companyId, runId)) !== true ||
    (download &&
      (typeof grant.canDownloadRun !== "function" || (await grant.canDownloadRun(scope.companyId, runId)) !== true))
  )
    throw new TemplateError("FORBIDDEN", "Report run access denied");
  const [run] = await db
    .select()
    .from(reportRuns)
    .where(and(eq(reportRuns.companyId, scope.companyId), eq(reportRuns.id, runId)))
    .limit(1);
  if (
    !run ||
    !run.artifactId ||
    !run.finishedAt ||
    (run.mode !== "preview" && run.mode !== "manual" && run.mode !== "scheduled") ||
    (run.mode === "preview"
      ? run.state !== "blocked" || run.principalUserId !== grant.actorId || run.snapshotMetadata.previewReady !== true
      : run.state !== "validated")
  )
    throw new TemplateError("NOT_FOUND", "Report artifact unavailable");
  const command: InternalGenerateCommand = {
    templateId: run.templateId,
    versionId: run.versionId,
    mode: run.mode,
    reportingDate: String(run.snapshotMetadata.reportingDate),
    timezone: run.timezone,
  };
  const loaded = await loadRunTemplate(command, grant, { archiveRead: true });
  if (loaded.context.companyId !== scope.companyId || loaded.definitionSha256 !== run.snapshotMetadata.definitionSha256)
    throw new TemplateError("FORBIDDEN", "Report scope changed");
  const expectedCompanies = [...new Set(loaded.request?.datasets.flatMap((d) => d.request.companyIds) ?? [])].sort(
    (a, b) => a - b
  );
  if (JSON.stringify(expectedCompanies) !== JSON.stringify(run.snapshotMetadata.companyIds))
    throw new TemplateError("FORBIDDEN", "Report source commitment unavailable");
  if (
    typeof grant.canUseArtifact !== "function" ||
    (await grant.canUseArtifact(scope.companyId, run.artifactId)) !== true
  )
    throw new TemplateError("FORBIDDEN", "Report artifact permission denied");
  const [artifact] = await db
    .select()
    .from(reportArtifacts)
    .where(and(eq(reportArtifacts.companyId, scope.companyId), eq(reportArtifacts.id, run.artifactId)))
    .limit(1);
  if (
    !artifact ||
    artifact.kind !== "generated" ||
    artifact.deletedAt ||
    !artifact.expiresAt ||
    artifact.expiresAt.getTime() <= Date.now() ||
    artifact.sha256 !== run.snapshotMetadata.artifactSha256 ||
    !qualityMatches(run.snapshotMetadata, artifact.sha256)
  )
    throw new TemplateError("NOT_FOUND", "Report artifact unavailable");
  return { run, artifact, context: loaded.context as TemplateContext };
}
