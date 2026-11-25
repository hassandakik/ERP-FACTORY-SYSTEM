import { randomUUID } from "node:crypto";
import { and, eq, lte, or, asc, sql } from "drizzle-orm";
import { db, type DatabaseOrTransaction } from "../../db";
import {
  reportSchedules,
  reportRuns,
  reportRunSources,
  reportRunValidations,
  reportAuditEvents,
  reportScheduleRecipients,
  reportRecipients,
} from "@shared/schema";
import { recurrenceSchema, SCHEDULE_LIMITS as L } from "@shared/reportBuilder/scheduleCommands";
import { getDatabaseScopeRuntimeContext } from "../security/databaseScopeRuntimeContext";
import { TemplateRepository, readDefinition } from "./templateRepository";
import { TemplateError, authorizeDefinition, type TemplateContext } from "./templateAccess";
import { loadRunTemplate, type ReportRunGrant, type InternalGenerateCommand } from "./runAccess";
import { dueScheduleOccurrence } from "./scheduleRecurrence";
import { reportDateAt, sha256 } from "./snapshotProvenance";
type Schedule = typeof reportSchedules.$inferSelect;
type Run = typeof reportRuns.$inferSelect;
export interface ScheduledClaim {
  runId: string;
  token: string;
  scheduleId: string;
  scheduleRevision: string;
  scheduledFor: string;
}
function owner(grant: ReportRunGrant) {
  const scope = getDatabaseScopeRuntimeContext();
  if (!scope || scope.kind !== "tenant" || !grant.actorId)
    throw new TemplateError("FORBIDDEN", "Scheduled principal scope required");
  return scope.companyId;
}
export function scheduledCommand(schedule: Schedule, scheduledFor: Date): InternalGenerateCommand {
  return {
    templateId: schedule.templateId,
    versionId: schedule.versionId,
    mode: "scheduled",
    reportingDate: reportDateAt(scheduledFor.toISOString(), schedule.timezone),
    timezone: schedule.timezone,
  };
}
export async function listDueReportSchedules(grant: ReportRunGrant, now: Date) {
  return db
    .select()
    .from(reportSchedules)
    .where(
      and(
        eq(reportSchedules.companyId, owner(grant)),
        eq(reportSchedules.principalUserId, grant.actorId),
        eq(reportSchedules.enabled, true),
        lte(reportSchedules.nextRunAt, now)
      )
    )
    .orderBy(asc(reportSchedules.nextRunAt), asc(reportSchedules.id))
    .limit(L.batch);
}
async function lockSchedule(
  tx: DatabaseOrTransaction,
  context: TemplateContext,
  templateId: string,
  scheduleId: string
) {
  const repo = new TemplateRepository(tx, context);
  const template = await repo.getTemplate(templateId, true);
  const [schedule] = await tx
    .select()
    .from(reportSchedules)
    .where(
      and(
        eq(reportSchedules.companyId, context.companyId),
        eq(reportSchedules.templateId, templateId),
        eq(reportSchedules.id, scheduleId)
      )
    )
    .limit(1)
    .for("update");
  return { template, schedule, repo };
}
type Occurrence = NonNullable<ReturnType<typeof dueScheduleOccurrence>>;
type LoadedTemplate = Awaited<ReturnType<typeof loadRunTemplate>>;

function sameScheduleRevision(
  schedule: Schedule | undefined,
  candidate: Schedule,
  actorId: string
): schedule is Schedule {
  return (
    !!schedule &&
    schedule.enabled &&
    schedule.principalUserId === actorId &&
    schedule.versionId === candidate.versionId &&
    schedule.updatedAt.getTime() === candidate.updatedAt.getTime() &&
    schedule.nextRunAt?.getTime() === candidate.nextRunAt?.getTime()
  );
}

async function captureDeliveryRecipients(tx: DatabaseOrTransaction, companyId: number, scheduleId: string) {
  const recipients = await tx
    .select({ id: reportRecipients.id, updatedAt: reportRecipients.updatedAt })
    .from(reportScheduleRecipients)
    .innerJoin(
      reportRecipients,
      and(
        eq(reportRecipients.companyId, reportScheduleRecipients.companyId),
        eq(reportRecipients.id, reportScheduleRecipients.recipientId)
      )
    )
    .where(and(eq(reportScheduleRecipients.companyId, companyId), eq(reportScheduleRecipients.scheduleId, scheduleId)))
    .orderBy(reportRecipients.id)
    .limit(51);
  if (recipients.length > 50) throw new TemplateError("LIMIT", "Schedule recipient limit exceeded");
  return recipients.map((r) => ({ id: r.id, revision: r.updatedAt.toISOString() }));
}

async function recordQueuedRun(
  tx: DatabaseOrTransaction,
  context: TemplateContext,
  run: {
    id: string;
    companyIds: number[];
    scheduleId: string;
    scheduledFor: Date;
  }
) {
  if (run.companyIds.length)
    await tx.insert(reportRunSources).values(
      run.companyIds.map((sourceCompanyId) => ({
        companyId: context.companyId,
        runId: run.id,
        sourceCompanyId,
        sourceMetadata: {},
      }))
    );
  await tx.insert(reportAuditEvents).values({
    companyId: context.companyId,
    entityType: "report-run",
    entityId: run.id,
    action: "scheduled-queued",
    actorId: context.actorId,
    metadata: { scheduleId: run.scheduleId, scheduledFor: run.scheduledFor.toISOString() },
  });
}

async function insertScheduledOccurrence(
  tx: DatabaseOrTransaction,
  loaded: LoadedTemplate,
  input: {
    schedule: Schedule;
    command: InternalGenerateCommand;
    scheduledFor: Date;
    companyIds: number[];
  }
) {
  const { context } = loaded;
  const { schedule, command, scheduledFor, companyIds } = input;
  const deliveryRecipients = await captureDeliveryRecipients(tx, context.companyId, schedule.id);
  const id = randomUUID();
  const [inserted] = await tx
    .insert(reportRuns)
    .values({
      id,
      companyId: context.companyId,
      templateId: schedule.templateId,
      versionId: schedule.versionId,
      scheduleId: schedule.id,
      scheduledFor,
      mode: "scheduled",
      state: "queued",
      principalUserId: context.actorId,
      cutoffAt: scheduledFor,
      timezone: schedule.timezone,
      snapshotMetadata: {
        reportingDate: command.reportingDate,
        definitionSha256: loaded.definitionSha256,
        companyIds,
        scheduleRevision: schedule.updatedAt.toISOString(),
        generationAttempts: 0,
        deliveryRecipients,
      },
    })
    .onConflictDoNothing({ target: [reportRuns.companyId, reportRuns.scheduleId, reportRuns.scheduledFor] })
    .returning({ id: reportRuns.id });
  if (!inserted) return null;
  await recordQueuedRun(tx, context, { id: inserted.id, companyIds, scheduleId: schedule.id, scheduledFor });
  return inserted.id;
}

async function advanceOccurrence(
  tx: DatabaseOrTransaction,
  context: TemplateContext,
  schedule: Schedule,
  occurrence: Occurrence
) {
  await tx
    .update(reportSchedules)
    .set({ nextRunAt: occurrence.nextRunAt })
    .where(and(eq(reportSchedules.companyId, context.companyId), eq(reportSchedules.id, schedule.id)));
  if (occurrence.skippedBacklog)
    await tx.insert(reportAuditEvents).values({
      companyId: context.companyId,
      entityType: "report-schedule",
      entityId: schedule.id,
      action: "stale-occurrences-skipped",
      actorId: context.actorId,
      metadata: { nextRunAt: occurrence.nextRunAt.toISOString() },
    });
}

async function assertExecutionAllowed(
  grant: ReportRunGrant,
  companyId: number,
  templateId: string,
  scheduleId: string
) {
  if (
    typeof grant.canExecuteSchedule !== "function" ||
    (await grant.canExecuteSchedule(companyId, templateId, scheduleId)) !== true
  )
    throw new TemplateError("FORBIDDEN", "Schedule execution denied");
}

/** Called only in the current schedule principal's freshly resolved tenant scope. */
export async function enqueueScheduleOccurrence(candidate: Schedule, grant: ReportRunGrant, now: Date) {
  if (
    candidate.companyId !== owner(grant) ||
    candidate.principalUserId !== grant.actorId ||
    !candidate.enabled ||
    !candidate.nextRunAt
  )
    return null;
  await assertExecutionAllowed(grant, candidate.companyId, candidate.templateId, candidate.id);
  const occurrence = dueScheduleOccurrence(
    recurrenceSchema.parse(candidate.recurrence),
    candidate.timezone,
    candidate.nextRunAt,
    now
  );
  if (!occurrence) return null;
  // Check dated scope outside write transaction; never create a job with elevated grants.
  const command = scheduledCommand(candidate, occurrence.scheduledFor ?? now);
  const loaded = await loadRunTemplate(command, grant);
  const { context } = loaded;
  const companyIds = [...new Set(loaded.request?.datasets.flatMap((d) => d.request.companyIds) ?? [])].sort(
    (a, b) => a - b
  );
  return db.transaction(async (tx) => {
    const { template, schedule, repo } = await lockSchedule(tx, context, candidate.templateId, candidate.id);
    if (template.archived || !sameScheduleRevision(schedule, candidate, grant.actorId)) return null;
    const version = await repo.getVersion(template.id, schedule.versionId);
    if (version.state !== "published" || sha256(JSON.stringify(readDefinition(version))) !== loaded.definitionSha256)
      throw new TemplateError("CONFLICT", "Scheduled version changed");
    await authorizeDefinition(context, loaded.definition);
    const runId = occurrence.scheduledFor
      ? await insertScheduledOccurrence(tx, loaded, {
          schedule,
          command,
          scheduledFor: occurrence.scheduledFor,
          companyIds,
        })
      : null;
    await advanceOccurrence(tx, context, schedule, occurrence);
    return runId;
  });
}
export async function listClaimableScheduledRuns(grant: ReportRunGrant, now: Date) {
  return db
    .select()
    .from(reportRuns)
    .where(
      and(
        eq(reportRuns.companyId, owner(grant)),
        eq(reportRuns.principalUserId, grant.actorId),
        eq(reportRuns.mode, "scheduled"),
        or(eq(reportRuns.state, "queued"), and(eq(reportRuns.state, "running"), lte(reportRuns.claimExpiresAt, now)))
      )
    )
    .orderBy(asc(reportRuns.scheduledFor), asc(reportRuns.id))
    .limit(L.batch);
}
function validSchedule(run: Run, schedule: Schedule | undefined): boolean {
  return (
    !!schedule &&
    schedule.enabled &&
    schedule.versionId === run.versionId &&
    schedule.principalUserId === run.principalUserId &&
    schedule.timezone === run.timezone &&
    schedule.updatedAt.toISOString() === run.snapshotMetadata.scheduleRevision
  );
}
function claimableState(run: Run, now: Date): boolean {
  return run.state === "queued" || (run.state === "running" && !!run.claimExpiresAt && run.claimExpiresAt <= now);
}
type ScheduledRun = Run & { scheduleId: string; scheduledFor: Date };
function claimableRun(run: Run | undefined, actorId: string, now: Date): run is ScheduledRun {
  return (
    !!run &&
    run.mode === "scheduled" &&
    run.principalUserId === actorId &&
    !!run.scheduleId &&
    !!run.scheduledFor &&
    run.scheduledFor <= now &&
    claimableState(run, now)
  );
}
function validAttemptCount(attempts: unknown): attempts is number {
  return typeof attempts === "number" && Number.isInteger(attempts) && attempts >= 0 && attempts < 3;
}
function claimBlockReason(run: ScheduledRun, schedule: Schedule | undefined, archived: boolean, now: Date) {
  if (archived || !validSchedule(run, schedule)) return "SCHEDULE_CHANGED";
  if (run.scheduledFor.getTime() < now.getTime() - L.catchupHours * 3600000) return "OCCURRENCE_EXPIRED";
  if (!validAttemptCount(run.snapshotMetadata.generationAttempts)) return "GENERATION_ATTEMPTS_EXHAUSTED";
  return null;
}

export async function claimScheduledRun(
  candidate: Run,
  grant: ReportRunGrant,
  now: Date
): Promise<ScheduledClaim | null> {
  if (
    candidate.companyId !== owner(grant) ||
    candidate.principalUserId !== grant.actorId ||
    candidate.mode !== "scheduled" ||
    !candidate.scheduleId ||
    !candidate.scheduledFor
  )
    return null;
  await assertExecutionAllowed(grant, candidate.companyId, candidate.templateId, candidate.scheduleId);
  const context: TemplateContext = { companyId: candidate.companyId, actorId: grant.actorId, grant };
  return db.transaction(async (tx) => {
    const { template, schedule } = await lockSchedule(tx, context, candidate.templateId, candidate.scheduleId!);
    const [run] = await tx
      .select()
      .from(reportRuns)
      .where(and(eq(reportRuns.companyId, context.companyId), eq(reportRuns.id, candidate.id)))
      .limit(1)
      .for("update");
    if (!claimableRun(run, grant.actorId, now)) return null;
    const attempts = run.snapshotMetadata.generationAttempts;
    const reason = claimBlockReason(run, schedule, template.archived, now);
    if (reason) {
      await tx
        .update(reportRuns)
        .set({ state: "blocked", finishedAt: now, claimToken: null, claimExpiresAt: null })
        .where(and(eq(reportRuns.companyId, context.companyId), eq(reportRuns.id, run.id)));
      await tx
        .insert(reportRunValidations)
        .values({ companyId: context.companyId, runId: run.id, code: reason, severity: "error" });
      return null;
    }
    const token = randomUUID();
    await tx
      .update(reportRuns)
      .set({
        state: "running",
        claimToken: token,
        claimExpiresAt: new Date(now.getTime() + L.leaseMs),
        snapshotMetadata: { ...run.snapshotMetadata, generationAttempts: Number(attempts) + 1 },
      })
      .where(and(eq(reportRuns.companyId, context.companyId), eq(reportRuns.id, run.id)));
    return {
      runId: run.id,
      token,
      scheduleId: run.scheduleId,
      scheduleRevision: String(run.snapshotMetadata.scheduleRevision),
      scheduledFor: run.scheduledFor.toISOString(),
    };
  });
}
function assertRunLease(run: Run | undefined, context: TemplateContext, claim: ScheduledClaim): Run {
  if (
    !run ||
    run.mode !== "scheduled" ||
    run.state !== "running" ||
    run.claimToken !== claim.token ||
    !run.claimExpiresAt ||
    run.claimExpiresAt <= new Date() ||
    run.principalUserId !== context.actorId
  )
    throw new TemplateError("CONFLICT", "Scheduled claim lost");
  return run;
}
function assertRunCommitments(run: Run, command: InternalGenerateCommand, claim: ScheduledClaim) {
  if (
    run.templateId !== command.templateId ||
    run.versionId !== command.versionId ||
    run.scheduleId !== claim.scheduleId ||
    run.scheduledFor?.toISOString() !== claim.scheduledFor ||
    run.snapshotMetadata.scheduleRevision !== claim.scheduleRevision ||
    run.snapshotMetadata.reportingDate !== command.reportingDate ||
    run.timezone !== command.timezone
  )
    throw new TemplateError("CONFLICT", "Scheduled claim lost");
}

/** Check schedule identity and lease under the same lock order used by completion. */
export async function assertScheduledClaim(
  tx: DatabaseOrTransaction,
  context: TemplateContext,
  command: InternalGenerateCommand,
  claim: ScheduledClaim,
  renew = false
) {
  const { template, schedule } = await lockSchedule(tx, context, command.templateId, claim.scheduleId);
  const [run] = await tx
    .select()
    .from(reportRuns)
    .where(and(eq(reportRuns.companyId, context.companyId), eq(reportRuns.id, claim.runId)))
    .limit(1)
    .for("update");
  const current = assertRunLease(run, context, claim);
  assertRunCommitments(current, command, claim);
  if (template.archived || !validSchedule(current, schedule)) throw new TemplateError("CONFLICT", "Schedule changed");
  if (renew)
    await assertExecutionAllowed(
      context.grant as ReportRunGrant,
      context.companyId,
      command.templateId,
      claim.scheduleId
    );
  if (renew)
    await tx
      .update(reportRuns)
      .set({ claimExpiresAt: sql`statement_timestamp() + interval '15 minutes'` })
      .where(
        and(
          eq(reportRuns.companyId, context.companyId),
          eq(reportRuns.id, current.id),
          eq(reportRuns.claimToken, claim.token)
        )
      );
  return current;
}
export async function renewScheduledClaim(
  context: TemplateContext,
  command: InternalGenerateCommand,
  claim: ScheduledClaim
) {
  return db.transaction((tx) => assertScheduledClaim(tx, context, command, claim, true));
}
