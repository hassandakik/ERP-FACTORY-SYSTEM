import { randomUUID } from "node:crypto";
import { and, eq, lte, or, asc, sql } from "drizzle-orm";
import { db, type DatabaseOrTransaction } from "../../../db";
import { reportSchedules, reportRuns, reportRunValidations } from "@shared/schema";
import { SCHEDULE_LIMITS as L } from "@shared/reportBuilder/scheduleCommands";
import { TemplateError, type TemplateContext } from "../templateAccess";
import type { ReportRunGrant, InternalGenerateCommand } from "./runAccess";
import {
  owner,
  lockSchedule,
  assertExecutionAllowed,
  validSchedule,
  type Schedule,
  type Run,
} from "./scheduledRunScope";
export { scheduledCommand, enqueueScheduleOccurrence } from "./scheduledRunEnqueue";
export interface ScheduledClaim {
  runId: string;
  token: string;
  scheduleId: string;
  scheduleRevision: string;
  scheduledFor: string;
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
  const scheduleId = candidate.scheduleId;
  return db.transaction(async (tx) => {
    const { template, schedule } = await lockSchedule(tx, context, candidate.templateId, scheduleId);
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
