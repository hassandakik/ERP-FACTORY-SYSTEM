import { and, eq, inArray, asc, sql } from "drizzle-orm";
import { db, type DatabaseOrTransaction } from "../../db";
import {
  reportRuns,
  reportRecipients,
  reportSchedules,
  reportScheduleRecipients,
  reportDeliveries,
  reportRunValidations,
  reportAuditEvents,
} from "@shared/schema";
import { queueManualDeliverySchema, DELIVERY_LIMITS as L } from "@shared/reportBuilder/deliveryCommands";
import { qualityEvidenceSchema, qualityMatches } from "@shared/reportBuilder/quality";
import { parseCommand, TemplateError } from "./templateAccess";
import { loadReadableRun } from "./runAccess";
import { TemplateRepository } from "./templateRepository";
import { deliveryOwner, authorizeRecipientDelivery, type DeliveryGrant, type DeliveryRun } from "./deliveryAccess";
export async function assertDeliveryRunLocked(
  tx: DatabaseOrTransaction,
  loaded: Awaited<ReturnType<typeof loadReadableRun>>,
  grant: DeliveryGrant
) {
  const { context, run: original, artifact } = loaded;
  const repo = new TemplateRepository(tx, context);
  const template = await repo.getTemplate(original.templateId, true);
  if (template.archived) throw new TemplateError("ARCHIVED", "Template archived");
  if (original.mode === "scheduled") {
    const [schedule] = await tx
      .select()
      .from(reportSchedules)
      .where(
        and(
          eq(reportSchedules.companyId, context.companyId),
          eq(reportSchedules.id, original.scheduleId!),
          eq(reportSchedules.templateId, original.templateId)
        )
      )
      .limit(1)
      .for("update");
    if (
      !schedule ||
      !schedule.enabled ||
      schedule.versionId !== original.versionId ||
      schedule.principalUserId !== grant.actorId ||
      schedule.updatedAt.toISOString() !== original.snapshotMetadata.scheduleRevision
    )
      throw new TemplateError("CONFLICT", "Schedule changed");
  }
  const [run] = await tx
    .select()
    .from(reportRuns)
    .where(and(eq(reportRuns.companyId, context.companyId), eq(reportRuns.id, original.id)))
    .limit(1)
    .for("update");
  if (
    !run ||
    run.state !== "validated" ||
    run.mode === "preview" ||
    run.principalUserId !== grant.actorId ||
    run.artifactId !== artifact.id ||
    run.snapshotMetadata.artifactSha256 !== artifact.sha256 ||
    run.versionId !== original.versionId ||
    JSON.stringify(run.snapshotMetadata.companyIds) !== JSON.stringify(original.snapshotMetadata.companyIds) ||
    !artifact.expiresAt ||
    artifact.expiresAt <= new Date()
  )
    throw new TemplateError("FORBIDDEN", "Validated report unavailable");
  const quality = qualityEvidenceSchema.safeParse(run.snapshotMetadata.quality);
  if (!qualityMatches(run.snapshotMetadata, artifact.sha256) || !quality.success || quality.data.warningCount !== 0)
    throw new TemplateError("NOT_READY", "Delivery requires current warning-free validation");
  const errors = await tx
    .select({ id: reportRunValidations.id })
    .from(reportRunValidations)
    .where(
      and(
        eq(reportRunValidations.companyId, run.companyId),
        eq(reportRunValidations.runId, run.id),
        eq(reportRunValidations.severity, "error")
      )
    )
    .limit(1);
  if (errors.length) throw new TemplateError("NOT_READY", "Report has validation errors");
  const passes = await tx
    .select({ id: reportRunValidations.id })
    .from(reportRunValidations)
    .where(
      and(
        eq(reportRunValidations.companyId, run.companyId),
        eq(reportRunValidations.runId, run.id),
        eq(reportRunValidations.severity, "pass"),
        eq(reportRunValidations.code, "QUALITY_GATE_PASSED")
      )
    )
    .limit(2);
  if (passes.length !== 1) throw new TemplateError("NOT_READY", "Mandatory quality pass record unavailable");
  return run;
}
async function insertRecipients(
  tx: DatabaseOrTransaction,
  run: DeliveryRun,
  ids: readonly string[],
  grant: DeliveryGrant,
  scheduled: boolean
) {
  if (ids.length > L.recipients || new Set(ids).size !== ids.length)
    throw new TemplateError("LIMIT", "Recipient limit exceeded");
  if (!ids.length) return [];
  const recipients = await tx
    .select()
    .from(reportRecipients)
    .where(and(eq(reportRecipients.companyId, run.companyId), inArray(reportRecipients.id, [...ids])))
    .orderBy(reportRecipients.id)
    .for("update");
  if (recipients.length !== ids.length) throw new TemplateError("NOT_READY", "Recipient unavailable");
  if (scheduled) {
    const captured = run.snapshotMetadata.deliveryRecipients;
    if (
      !Array.isArray(captured) ||
      JSON.stringify(captured) !==
        JSON.stringify(recipients.map((r) => ({ id: r.id, revision: r.updatedAt.toISOString() })))
    )
      throw new TemplateError("CONFLICT", "Scheduled recipient approval changed");
  }
  for (const recipient of recipients) await authorizeRecipientDelivery(grant, run, recipient);
  const existing = await tx
    .select({ recipientId: reportDeliveries.recipientId })
    .from(reportDeliveries)
    .where(and(eq(reportDeliveries.companyId, run.companyId), eq(reportDeliveries.runId, run.id)))
    .limit(L.recipients + 1);
  if (new Set([...existing.map((r) => r.recipientId), ...ids]).size > L.recipients)
    throw new TemplateError("LIMIT", "Run recipient limit exceeded");
  const now = new Date();
  const rows = await tx
    .insert(reportDeliveries)
    .values(
      recipients.map((r) => ({
        companyId: run.companyId,
        runId: run.id,
        recipientId: r.id,
        chatIdSnapshot: r.chatId,
        state: "queued",
        nextAttemptAt: now,
        createdAt: now,
        updatedAt: now,
      }))
    )
    .onConflictDoNothing({ target: [reportDeliveries.companyId, reportDeliveries.runId, reportDeliveries.recipientId] })
    .returning();
  for (const row of rows)
    await tx
      .insert(reportAuditEvents)
      .values({
        companyId: run.companyId,
        entityType: "report-delivery",
        entityId: row.id,
        actorId: grant.actorId,
        action: "queued",
        metadata: {
          runId: run.id,
          recipientId: row.recipientId,
          recipientRevision: recipients.find((r) => r.id === row.recipientId)!.updatedAt.toISOString(),
          artifactSha256: run.snapshotMetadata.artifactSha256,
        },
      });
  return rows.map((r) => ({ id: r.id, recipientId: r.recipientId, state: r.state }));
}
export async function queueManualReportDelivery(input: unknown, grant: DeliveryGrant) {
  const command = parseCommand(queueManualDeliverySchema, input);
  deliveryOwner(grant);
  const loaded = await loadReadableRun(command.runId, grant, true);
  if (loaded.run.mode !== "manual")
    throw new TemplateError("FORBIDDEN", "Manual delivery requires a validated manual report");
  return db.transaction(async (tx) => {
    const run = await assertDeliveryRunLocked(tx, loaded, grant);
    return insertRecipients(tx, run, command.recipientIds, grant, false);
  });
}
export async function queueScheduledReportDelivery(runId: string, grant: DeliveryGrant) {
  deliveryOwner(grant);
  const loaded = await loadReadableRun(runId, grant, true);
  if (loaded.run.mode !== "scheduled") throw new TemplateError("FORBIDDEN", "Scheduled run required");
  return db.transaction(async (tx) => {
    const run = await assertDeliveryRunLocked(tx, loaded, grant);
    if (run.snapshotMetadata.deliveryQueued === true) return [];
    if (
      !run.scheduleId ||
      typeof grant.canExecuteSchedule !== "function" ||
      (await grant.canExecuteSchedule(run.companyId, run.templateId, run.scheduleId)) !== true
    )
      throw new TemplateError("FORBIDDEN", "Schedule execution denied");
    const links = await tx
      .select({ id: reportScheduleRecipients.recipientId })
      .from(reportScheduleRecipients)
      .where(
        and(
          eq(reportScheduleRecipients.companyId, run.companyId),
          eq(reportScheduleRecipients.scheduleId, run.scheduleId)
        )
      )
      .orderBy(reportScheduleRecipients.recipientId)
      .limit(L.recipients + 1);
    const captured = run.snapshotMetadata.deliveryRecipients;
    if (
      !Array.isArray(captured) ||
      JSON.stringify(captured.map((r) => r?.id)) !== JSON.stringify(links.map((l) => l.id))
    )
      throw new TemplateError("CONFLICT", "Scheduled recipient list changed");
    const rows = await insertRecipients(
      tx,
      run,
      links.map((l) => l.id),
      grant,
      true
    );
    await tx
      .update(reportRuns)
      .set({ snapshotMetadata: { ...run.snapshotMetadata, deliveryQueued: true } })
      .where(and(eq(reportRuns.companyId, run.companyId), eq(reportRuns.id, run.id)));
    return rows;
  });
}
export async function listPendingScheduledDeliveries(grant: DeliveryGrant) {
  return db
    .select({ id: reportRuns.id })
    .from(reportRuns)
    .where(
      and(
        eq(reportRuns.companyId, deliveryOwner(grant)),
        eq(reportRuns.principalUserId, grant.actorId),
        eq(reportRuns.mode, "scheduled"),
        eq(reportRuns.state, "validated"),
        sql`COALESCE(${reportRuns.snapshotMetadata}->>'deliveryQueued','false') <> 'true'`
      )
    )
    .orderBy(asc(reportRuns.finishedAt), asc(reportRuns.id))
    .limit(L.batch);
}
