import { and, eq, desc, sql, type SQL } from "drizzle-orm";
import type { z } from "zod";
import { db } from "../../db";
import { reportRuns, reportArtifacts, reportRunValidations, reportDeliveries } from "@shared/schema";
import {
  listReportHistorySchema,
  reportHistoryDetailSchema,
  type ReportHistoryItem,
  type ReportHistoryDetail,
} from "@shared/reportBuilder/archiveCommands";
import { compileTemplateSnapshot } from "@shared/reportBuilder/templateDefinition";
import { getDatabaseScopeRuntimeContext } from "../security/databaseScopeRuntimeContext";
import { authorizeDefinition, parseCommand, templateContext, TemplateError } from "./templateAccess";
import { TemplateRepository, readDefinition } from "./automation-grant/templateRepository";
import { authorizeReportSource } from "./source-engine/sourceEngine";
import { ReportSourceError } from "@shared/reportBuilder/dataSources";
import { sha256 } from "./automation-grant/snapshotProvenance";
import { snapshotRequestCompanyIds } from "./automation-grant/reportRunScope";
import type { ReportRunGrant } from "./automation-grant/runAccess";
type Run = typeof reportRuns.$inferSelect;
type Artifact = typeof reportArtifacts.$inferSelect;
function owner(grant: ReportRunGrant) {
  const scope = getDatabaseScopeRuntimeContext();
  if (!scope || scope.kind !== "tenant" || !grant?.actorId || typeof grant.canReadRun !== "function")
    throw new TemplateError("FORBIDDEN", "Report history unavailable");
  return scope.companyId;
}
/** Metadata authorization independent of artifact availability. An expired file
 * does not erase the historical validation/delivery record. No source values
 * or arbitrary snapshot metadata are returned by these endpoints.
 */
async function authorizeHistory(run: Run, grant: ReportRunGrant) {
  if (
    run.companyId !== owner(grant) ||
    (await grant.canReadRun(run.companyId, run.id)) !== true ||
    (run.mode === "preview" && run.principalUserId !== grant.actorId)
  )
    throw new TemplateError("FORBIDDEN", "Report history unavailable");
  const context = await templateContext(grant, "read", run.templateId);
  const definition = await db.transaction(
    async (tx) => {
      const repo = new TemplateRepository(tx, context);
      await repo.getTemplate(run.templateId);
      const version = await repo.getVersion(run.templateId, run.versionId);
      const definition = readDefinition(version);
      await authorizeDefinition(context, definition);
      if (sha256(JSON.stringify(definition)) !== run.snapshotMetadata.definitionSha256)
        throw new TemplateError("FORBIDDEN", "Report version commitment unavailable");
      return definition;
    },
    { accessMode: "read only" }
  );
  const request = compileTemplateSnapshot(definition, String(run.snapshotMetadata.reportingDate), run.timezone);
  const companies = snapshotRequestCompanyIds(request);
  if (JSON.stringify(companies) !== JSON.stringify(run.snapshotMetadata.companyIds))
    throw new TemplateError("FORBIDDEN", "Report source commitment unavailable");
  for (const dataset of request?.datasets ?? []) await authorizeReportSource(dataset.request, grant);
}
export function historyArtifactState(
  artifact: Pick<Artifact, "deletedAt" | "expiresAt" | "sha256" | "sizeBytes" | "kind">,
  expectedHash: unknown,
  now: Date
): NonNullable<ReportHistoryItem["artifact"]>["state"] {
  if (artifact.kind !== "generated" || artifact.sha256 !== expectedHash || artifact.sizeBytes <= 0)
    return "unavailable";
  if (artifact.deletedAt) return "removed";
  if (!artifact.expiresAt) return "unavailable";
  return artifact.expiresAt <= now ? "expired" : "available";
}
async function summarize(run: Run, grant: ReportRunGrant): Promise<ReportHistoryItem> {
  let artifact: ReportHistoryItem["artifact"] = null;
  if (
    run.artifactId &&
    typeof grant.canUseArtifact === "function" &&
    (await grant.canUseArtifact(run.companyId, run.artifactId)) === true
  ) {
    const [row] = await db
      .select()
      .from(reportArtifacts)
      .where(and(eq(reportArtifacts.companyId, run.companyId), eq(reportArtifacts.id, run.artifactId)))
      .limit(1);
    if (row)
      artifact = {
        state: historyArtifactState(row, run.snapshotMetadata.artifactSha256, new Date()),
        sha256: row.sha256,
        sizeBytes: row.sizeBytes,
        expiresAt: row.expiresAt?.toISOString() ?? null,
      };
  }
  return {
    id: run.id,
    templateId: run.templateId,
    versionId: run.versionId,
    mode: run.mode,
    state: run.state,
    reportingDate: typeof run.snapshotMetadata.reportingDate === "string" ? run.snapshotMetadata.reportingDate : null,
    timezone: run.timezone,
    scheduledFor: run.scheduledFor?.toISOString() ?? null,
    createdAt: run.createdAt.toISOString(),
    finishedAt: run.finishedAt?.toISOString() ?? null,
    artifact,
  };
}
type HistoryListCommand = z.output<typeof listReportHistorySchema>;
function historyFilters(command: HistoryListCommand, companyId: number, stamp: SQL) {
  return and(
    eq(reportRuns.companyId, companyId),
    command.templateId ? eq(reportRuns.templateId, command.templateId) : undefined,
    command.mode ? eq(reportRuns.mode, command.mode) : undefined,
    command.state ? eq(reportRuns.state, command.state) : undefined,
    command.after
      ? sql`(${stamp}, ${reportRuns.id}) < (${command.after.createdAt}::timestamptz, ${command.after.id}::uuid)`
      : undefined
  );
}
/** Runs the caller may no longer see are omitted from a page instead of failing it. */
function isHiddenHistoryError(error: unknown): boolean {
  return (
    (error instanceof TemplateError || error instanceof ReportSourceError) &&
    ["FORBIDDEN", "NOT_FOUND"].includes(error.code)
  );
}
export async function listReportHistory(input: unknown, grant: ReportRunGrant) {
  const command = parseCommand(listReportHistorySchema, input),
    companyId = owner(grant);
  // JS dates have millisecond precision. Use the same truncated timestamp for
  // ordering and cursor comparison, with ID as deterministic tie breaker.
  const stamp = sql`date_trunc('milliseconds', ${reportRuns.createdAt})`;
  const rows = await db
    .select()
    .from(reportRuns)
    .where(historyFilters(command, companyId, stamp))
    .orderBy(desc(stamp), desc(reportRuns.id))
    .limit(command.limit + 1);
  const page = rows.slice(0, command.limit),
    items: ReportHistoryItem[] = [];
  for (const row of page) {
    try {
      await authorizeHistory(row, grant);
      items.push(await summarize(row, grant));
    } catch (error) {
      if (!isHiddenHistoryError(error)) throw error;
    }
  }
  const last = page.at(-1);
  return {
    items,
    next: rows.length > command.limit && last ? { createdAt: last.createdAt.toISOString(), id: last.id } : null,
  };
}
export async function readReportHistory(input: unknown, grant: ReportRunGrant): Promise<ReportHistoryDetail> {
  const command = parseCommand(reportHistoryDetailSchema, input),
    companyId = owner(grant);
  const [run] = await db
    .select()
    .from(reportRuns)
    .where(and(eq(reportRuns.companyId, companyId), eq(reportRuns.id, command.runId)))
    .limit(1);
  if (!run) throw new TemplateError("NOT_FOUND", "Report history unavailable");
  await authorizeHistory(run, grant);
  const summary = await summarize(run, grant);
  const issues = await db
    .select({
      code: reportRunValidations.code,
      severity: reportRunValidations.severity,
      worksheetKey: reportRunValidations.worksheetKey,
    })
    .from(reportRunValidations)
    .where(and(eq(reportRunValidations.companyId, companyId), eq(reportRunValidations.runId, run.id)))
    .orderBy(reportRunValidations.createdAt, reportRunValidations.id)
    .limit(1024);
  const counts = await db
    .select({ state: reportDeliveries.state, count: sql<number>`count(*)::int` })
    .from(reportDeliveries)
    .where(and(eq(reportDeliveries.companyId, companyId), eq(reportDeliveries.runId, run.id)))
    .groupBy(reportDeliveries.state);
  await authorizeHistory(run, grant);
  return { ...summary, issues, deliveryCounts: Object.fromEntries(counts.map((r) => [r.state, r.count])) };
}
