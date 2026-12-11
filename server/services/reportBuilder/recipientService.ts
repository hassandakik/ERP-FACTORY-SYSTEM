import { and, eq, gt, inArray } from "drizzle-orm";
import { db, type DatabaseOrTransaction } from "../../db";
import { reportRecipients, reportSchedules, reportScheduleRecipients, reportAuditEvents } from "@shared/schema";
import {
  createRecipientSchema,
  setRecipientEnabledSchema,
  listRecipientsSchema,
  setScheduleRecipientsSchema,
} from "@shared/reportBuilder/deliveryCommands";
import { parseCommand, templateContext, TemplateError } from "./templateAccess";
import { TemplateRepository } from "./automation-grant/templateRepository";
import { deliveryOwner, requireRecipientGrant, type DeliveryGrant } from "./automation-grant/deliveryAccess";
type Tx = DatabaseOrTransaction;
type AuditTarget = Pick<typeof reportAuditEvents.$inferInsert, "entityType" | "entityId" | "action">;
async function audit(tx: Tx, companyId: number, actorId: string, target: AuditTarget) {
  await tx.insert(reportAuditEvents).values({ companyId, actorId, ...target, metadata: {} });
}
export async function createReportRecipient(input: unknown, grant: DeliveryGrant) {
  const command = parseCommand(createRecipientSchema, input),
    companyId = deliveryOwner(grant);
  await requireRecipientGrant(grant, "create", companyId);
  return db.transaction(async (tx) => {
    const [row] = await tx
      .insert(reportRecipients)
      .values({ ...command, companyId, createdBy: grant.actorId, enabled: false })
      .returning();
    await audit(tx, companyId, grant.actorId, { entityType: "report-recipient", entityId: row.id, action: "created" });
    return row;
  });
}
export async function setReportRecipientEnabled(input: unknown, grant: DeliveryGrant) {
  const command = parseCommand(setRecipientEnabledSchema, input),
    companyId = deliveryOwner(grant);
  await requireRecipientGrant(grant, command.enabled ? "enable" : "disable", companyId, command.recipientId);
  return db.transaction(async (tx) => {
    const [row] = await tx
      .select()
      .from(reportRecipients)
      .where(and(eq(reportRecipients.companyId, companyId), eq(reportRecipients.id, command.recipientId)))
      .limit(1)
      .for("update");
    if (!row) throw new TemplateError("NOT_FOUND", "Recipient unavailable");
    if (row.updatedAt.getTime() !== Date.parse(command.expectedUpdatedAt))
      throw new TemplateError("CONFLICT", "Recipient changed");
    if (row.enabled === command.enabled) return row;
    const [updated] = await tx
      .update(reportRecipients)
      .set({ enabled: command.enabled, updatedAt: new Date(Math.max(Date.now(), row.updatedAt.getTime() + 1)) })
      .where(and(eq(reportRecipients.companyId, companyId), eq(reportRecipients.id, row.id)))
      .returning();
    await audit(tx, companyId, grant.actorId, {
      entityType: "report-recipient",
      entityId: row.id,
      action: command.enabled ? "enabled" : "disabled",
    });
    return updated;
  });
}
export async function listReportRecipients(input: unknown, grant: DeliveryGrant) {
  const command = parseCommand(listRecipientsSchema, input),
    companyId = deliveryOwner(grant);
  await requireRecipientGrant(grant, "list", companyId);
  const rows = await db
    .select()
    .from(reportRecipients)
    .where(
      and(eq(reportRecipients.companyId, companyId), command.after ? gt(reportRecipients.id, command.after) : undefined)
    )
    .orderBy(reportRecipients.id)
    .limit(command.limit + 1);
  const items = [];
  for (const row of rows.slice(0, command.limit))
    if ((await grant.canManageRecipient("list", companyId, row.id)) === true) items.push(row);
  return { items, next: rows.length > command.limit ? rows[command.limit - 1].id : null };
}
export async function setReportScheduleRecipients(input: unknown, grant: DeliveryGrant) {
  const command = parseCommand(setScheduleRecipientsSchema, input);
  const context = await templateContext(grant, "edit", command.templateId);
  if (
    typeof grant.canConfigureRecipients !== "function" ||
    (await grant.canConfigureRecipients(context.companyId, command.templateId, command.scheduleId)) !== true
  )
    throw new TemplateError("FORBIDDEN", "Schedule recipient configuration denied");
  return db.transaction(async (tx) => {
    const repo = new TemplateRepository(tx, context);
    const template = await repo.getTemplate(command.templateId, true);
    if (template.archived) throw new TemplateError("ARCHIVED", "Template archived");
    const [schedule] = await tx
      .select()
      .from(reportSchedules)
      .where(
        and(
          eq(reportSchedules.companyId, context.companyId),
          eq(reportSchedules.templateId, command.templateId),
          eq(reportSchedules.id, command.scheduleId)
        )
      )
      .limit(1)
      .for("update");
    if (!schedule || schedule.enabled || schedule.updatedAt.getTime() !== Date.parse(command.expectedUpdatedAt))
      throw new TemplateError("CONFLICT", "Disable and refresh schedule before changing recipients");
    const ids = [...command.recipientIds].sort();
    const recipients = ids.length
      ? await tx
          .select()
          .from(reportRecipients)
          .where(and(eq(reportRecipients.companyId, context.companyId), inArray(reportRecipients.id, ids)))
          .orderBy(reportRecipients.id)
          .for("update")
      : [];
    if (recipients.length !== ids.length || recipients.some((r) => !r.enabled))
      throw new TemplateError("NOT_READY", "All selected recipients must be approved and enabled");
    for (const recipient of recipients) await requireRecipientGrant(grant, "list", context.companyId, recipient.id);
    await tx
      .delete(reportScheduleRecipients)
      .where(
        and(
          eq(reportScheduleRecipients.companyId, context.companyId),
          eq(reportScheduleRecipients.scheduleId, schedule.id)
        )
      );
    if (ids.length)
      await tx
        .insert(reportScheduleRecipients)
        .values(ids.map((recipientId) => ({ companyId: context.companyId, scheduleId: schedule.id, recipientId })));
    const [updated] = await tx
      .update(reportSchedules)
      .set({ updatedAt: new Date(Math.max(Date.now(), schedule.updatedAt.getTime() + 1)) })
      .where(and(eq(reportSchedules.companyId, context.companyId), eq(reportSchedules.id, schedule.id)))
      .returning();
    await audit(tx, context.companyId, grant.actorId, {
      entityType: "report-schedule",
      entityId: schedule.id,
      action: "recipients-replaced",
    });
    return { schedule: updated, recipientIds: ids };
  });
}
export async function listScheduleRecipientIds(
  input: { templateId: string; scheduleId: string },
  grant: DeliveryGrant
) {
  const context = await templateContext(grant, "read", input.templateId);
  if (
    typeof grant.canConfigureRecipients !== "function" ||
    (await grant.canConfigureRecipients(context.companyId, input.templateId, input.scheduleId)) !== true
  )
    throw new TemplateError("FORBIDDEN", "Schedule recipient access denied");
  const [schedule] = await db
    .select({ id: reportSchedules.id })
    .from(reportSchedules)
    .where(
      and(
        eq(reportSchedules.companyId, context.companyId),
        eq(reportSchedules.templateId, input.templateId),
        eq(reportSchedules.id, input.scheduleId)
      )
    )
    .limit(1);
  if (!schedule) throw new TemplateError("NOT_FOUND", "Schedule unavailable");
  const links = await db
    .select({ id: reportScheduleRecipients.recipientId })
    .from(reportScheduleRecipients)
    .where(
      and(
        eq(reportScheduleRecipients.companyId, context.companyId),
        eq(reportScheduleRecipients.scheduleId, schedule.id)
      )
    )
    .limit(51);
  if (links.length > 50) throw new TemplateError("LIMIT", "Recipient limit exceeded");
  return links.map((l) => l.id);
}
