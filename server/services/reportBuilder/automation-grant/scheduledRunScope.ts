// Extracted from ./scheduledRunQueue.ts
import { and, eq } from "drizzle-orm";
import type { DatabaseOrTransaction } from "../../../db";
import { reportSchedules, reportRuns } from "@shared/schema";
import { getDatabaseScopeRuntimeContext } from "../../security/databaseScopeRuntimeContext";
import { TemplateRepository } from "./templateRepository";
import { TemplateError, type TemplateContext } from "../templateAccess";
import type { ReportRunGrant } from "./runAccess";
export type Schedule = typeof reportSchedules.$inferSelect;
export type Run = typeof reportRuns.$inferSelect;
export function owner(grant: ReportRunGrant) {
  const scope = getDatabaseScopeRuntimeContext();
  if (!scope || scope.kind !== "tenant" || !grant.actorId)
    throw new TemplateError("FORBIDDEN", "Scheduled principal scope required");
  return scope.companyId;
}
export async function lockSchedule(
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

export async function assertExecutionAllowed(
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
export function validSchedule(run: Run, schedule: Schedule | undefined): boolean {
  return (
    !!schedule &&
    schedule.enabled &&
    schedule.versionId === run.versionId &&
    schedule.principalUserId === run.principalUserId &&
    schedule.timezone === run.timezone &&
    schedule.updatedAt.toISOString() === run.snapshotMetadata.scheduleRevision
  );
}
