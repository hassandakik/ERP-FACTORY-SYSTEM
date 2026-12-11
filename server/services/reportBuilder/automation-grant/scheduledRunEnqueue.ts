// Extracted from ./scheduledRunQueue.ts
import { randomUUID } from "node:crypto";
import { and, eq } from "drizzle-orm";
import { db, type DatabaseOrTransaction } from "../../../db";
import {
  reportSchedules,
  reportRuns,
  reportRunSources,
  reportAuditEvents,
  reportScheduleRecipients,
  reportRecipients,
} from "@shared/schema";
import { recurrenceSchema } from "@shared/reportBuilder/scheduleCommands";
import { readDefinition } from "./templateRepository";
import { TemplateError, authorizeDefinition, type TemplateContext } from "../templateAccess";
import { loadRunTemplate, type ReportRunGrant, type InternalGenerateCommand } from "./runAccess";
import { dueScheduleOccurrence } from "./scheduleRecurrence";
import { reportDateAt, sha256 } from "./snapshotProvenance";
import { owner, lockSchedule, assertExecutionAllowed, type Schedule } from "./scheduledRunScope";
export function scheduledCommand(schedule: Schedule, scheduledFor: Date): InternalGenerateCommand {
  return {
    templateId: schedule.templateId,
    versionId: schedule.versionId,
    mode: "scheduled",
    reportingDate: reportDateAt(scheduledFor.toISOString(), schedule.timezone),
    timezone: schedule.timezone,
  };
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
