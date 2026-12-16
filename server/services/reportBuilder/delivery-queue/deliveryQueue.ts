import { and, eq, inArray, asc, sql } from "drizzle-orm";
import { db, type DatabaseOrTransaction } from "../../../db";
import {
  reportRuns,
  reportRecipients,
  reportScheduleRecipients,
  reportDeliveries,
  reportAuditEvents,
} from "@shared/schema";
import { queueManualDeliverySchema, DELIVERY_LIMITS as L } from "@shared/reportBuilder/deliveryCommands";
import { parseCommand, TemplateError } from "../templateAccess";
import { loadReadableRun } from "../automation-grant/runAccess";
import {
  deliveryOwner,
  authorizeRecipientDelivery,
  type DeliveryGrant,
  type DeliveryRun,
  type Recipient,
} from "../automation-grant/deliveryAccess";
import { assertDeliveryRunLocked } from "./deliveryEligibility";
import { defined } from "@shared/defined";
export { assertDeliveryRunLocked } from "./deliveryEligibility";

function assertCapturedRecipients(run: DeliveryRun, recipients: Recipient[]): void {
  const captured = run.snapshotMetadata.deliveryRecipients;
  if (
    !Array.isArray(captured) ||
    JSON.stringify(captured) !==
      JSON.stringify(recipients.map((r) => ({ id: r.id, revision: r.updatedAt.toISOString() })))
  ) {
    throw new TemplateError("CONFLICT", "Scheduled recipient approval changed");
  }
}

async function persistQueuedRecipients(
  tx: DatabaseOrTransaction,
  run: DeliveryRun,
  recipients: Recipient[],
  grant: DeliveryGrant
) {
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
    .onConflictDoNothing({
      target: [reportDeliveries.companyId, reportDeliveries.runId, reportDeliveries.recipientId],
    })
    .returning();
  for (const row of rows) {
    await tx.insert(reportAuditEvents).values({
      companyId: run.companyId,
      entityType: "report-delivery",
      entityId: row.id,
      actorId: grant.actorId,
      action: "queued",
      metadata: {
        runId: run.id,
        recipientId: row.recipientId,
        recipientRevision: defined(
          recipients.find((r) => r.id === row.recipientId),
          `queued recipient ${row.recipientId}`
        ).updatedAt.toISOString(),
        artifactSha256: run.snapshotMetadata.artifactSha256,
      },
    });
  }
  return rows.map((r) => ({ id: r.id, recipientId: r.recipientId, state: r.state }));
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
  if (scheduled) assertCapturedRecipients(run, recipients);
  for (const recipient of recipients) await authorizeRecipientDelivery(grant, run, recipient);
  const existing = await tx
    .select({ recipientId: reportDeliveries.recipientId })
    .from(reportDeliveries)
    .where(and(eq(reportDeliveries.companyId, run.companyId), eq(reportDeliveries.runId, run.id)))
    .limit(L.recipients + 1);
  if (new Set([...existing.map((r) => r.recipientId), ...ids]).size > L.recipients) {
    throw new TemplateError("LIMIT", "Run recipient limit exceeded");
  }
  return persistQueuedRecipients(tx, run, recipients, grant);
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
    ) {
      throw new TemplateError("FORBIDDEN", "Schedule execution denied");
    }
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
    ) {
      throw new TemplateError("CONFLICT", "Scheduled recipient list changed");
    }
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
