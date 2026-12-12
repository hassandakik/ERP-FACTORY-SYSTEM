import { and, eq, gt } from "drizzle-orm";
import { db } from "../../db";
import { reportSchedules, reportAuditEvents } from "@shared/schema";
import {
  createScheduleSchema,
  updateScheduleSchema,
  setScheduleEnabledSchema,
  listSchedulesSchema,
  recurrenceSchema,
  SCHEDULE_LIMITS as L,
} from "@shared/reportBuilder/scheduleCommands";
import {
  authorizeDefinition,
  parseCommand,
  templateContext,
  TemplateError,
  type TemplateContext,
} from "./templateAccess";
import { TemplateRepository, readDefinition } from "./automation-grant/templateRepository";
import { nextScheduleOccurrence } from "./automation-grant/scheduleRecurrence";
import type { ReportRunGrant } from "./automation-grant/runAccess";
export interface ScheduleGrant extends ReportRunGrant {
  canManageSchedule(
    action: "list" | "create" | "edit" | "enable" | "disable",
    companyId: number,
    templateId: string,
    scheduleId?: string
  ): Promise<boolean>;
}
async function scheduleContext(
  grant: ScheduleGrant,
  action: Parameters<ScheduleGrant["canManageSchedule"]>[0],
  templateId: string,
  scheduleId?: string
) {
  const context = await templateContext(grant, action === "list" ? "read" : "edit", templateId);
  if (
    typeof grant.canManageSchedule !== "function" ||
    (await grant.canManageSchedule(action, context.companyId, templateId, scheduleId)) !== true
  )
    throw new TemplateError("FORBIDDEN", "Schedule permission denied");
  return context;
}
type Tx = import("../../db").DatabaseOrTransaction;
async function verifyVersion(tx: Tx, context: TemplateContext, templateId: string, versionId: string) {
  const repo = new TemplateRepository(tx, context);
  const template = await repo.getTemplate(templateId, true);
  if (template.archived) throw new TemplateError("ARCHIVED", "Template archived");
  const version = await repo.getVersion(templateId, versionId);
  if (version.state !== "published") throw new TemplateError("NOT_READY", "Schedule requires published version");
  const definition = readDefinition(version);
  await authorizeDefinition(context, definition);
  await repo.validateArtifact(definition, version.sourceArtifactId);
}
async function audit(tx: Tx, context: TemplateContext, id: string, action: string) {
  await tx.insert(reportAuditEvents).values({
    companyId: context.companyId,
    entityType: "report-schedule",
    entityId: id,
    action,
    actorId: context.actorId,
    metadata: {},
  });
}
export async function createReportSchedule(input: unknown, grant: ScheduleGrant) {
  const command = parseCommand(createScheduleSchema, input);
  const context = await scheduleContext(grant, "create", command.templateId);
  return db.transaction(async (tx) => {
    await verifyVersion(tx, context, command.templateId, command.versionId);
    const existing = await tx
      .select({ id: reportSchedules.id })
      .from(reportSchedules)
      .where(and(eq(reportSchedules.companyId, context.companyId), eq(reportSchedules.templateId, command.templateId)))
      .limit(L.maxSchedules);
    if (existing.length >= L.maxSchedules) throw new TemplateError("LIMIT", "Schedule limit reached");
    const [row] = await tx
      .insert(reportSchedules)
      .values({
        ...command,
        companyId: context.companyId,
        principalUserId: context.actorId,
        createdBy: context.actorId,
        enabled: false,
        nextRunAt: null,
      })
      .returning();
    await audit(tx, context, row.id, "created");
    return row;
  });
}
async function lockedSchedule(tx: Tx, context: TemplateContext, templateId: string, id: string, expected: string) {
  const repo = new TemplateRepository(tx, context);
  await repo.getTemplate(templateId, true);
  const [row] = await tx
    .select()
    .from(reportSchedules)
    .where(
      and(
        eq(reportSchedules.companyId, context.companyId),
        eq(reportSchedules.templateId, templateId),
        eq(reportSchedules.id, id)
      )
    )
    .limit(1)
    .for("update");
  if (!row) throw new TemplateError("NOT_FOUND", "Schedule unavailable");
  if (row.updatedAt.getTime() !== Date.parse(expected)) throw new TemplateError("CONFLICT", "Schedule changed");
  return row;
}
export async function updateReportSchedule(input: unknown, grant: ScheduleGrant) {
  const command = parseCommand(updateScheduleSchema, input);
  const context = await scheduleContext(grant, "edit", command.templateId, command.scheduleId);
  return db.transaction(async (tx) => {
    const row = await lockedSchedule(tx, context, command.templateId, command.scheduleId, command.expectedUpdatedAt);
    if (row.enabled) throw new TemplateError("CONFLICT", "Disable schedule before editing");
    await verifyVersion(tx, context, command.templateId, command.versionId);
    const [updated] = await tx
      .update(reportSchedules)
      .set({
        name: command.name,
        versionId: command.versionId,
        timezone: command.timezone,
        recurrence: command.recurrence,
        principalUserId: context.actorId,
        nextRunAt: null,
        updatedAt: new Date(Math.max(Date.now(), row.updatedAt.getTime() + 1)),
      })
      .where(and(eq(reportSchedules.companyId, context.companyId), eq(reportSchedules.id, row.id)))
      .returning();
    await audit(tx, context, row.id, "updated");
    return updated;
  });
}
async function assertScheduleEnableAllowed(
  tx: Tx,
  context: TemplateContext,
  row: typeof reportSchedules.$inferSelect,
  grant: ScheduleGrant
) {
  await verifyVersion(tx, context, row.templateId, row.versionId);
  if (
    row.principalUserId !== context.actorId ||
    typeof grant.canGenerate !== "function" ||
    (await grant.canGenerate(context.companyId, row.templateId, "scheduled")) !== true ||
    typeof grant.canExecuteSchedule !== "function" ||
    (await grant.canExecuteSchedule(context.companyId, row.templateId, row.id)) !== true ||
    typeof grant.validateGenerated !== "function"
  )
    throw new TemplateError("FORBIDDEN", "Scheduled principal or validation gate unavailable");
}
export async function setReportScheduleEnabled(input: unknown, grant: ScheduleGrant) {
  const command = parseCommand(setScheduleEnabledSchema, input);
  const context = await scheduleContext(
    grant,
    command.enabled ? "enable" : "disable",
    command.templateId,
    command.scheduleId
  );
  return db.transaction(async (tx) => {
    const row = await lockedSchedule(tx, context, command.templateId, command.scheduleId, command.expectedUpdatedAt);
    if (command.enabled) await assertScheduleEnableAllowed(tx, context, row, grant);
    if (row.enabled === command.enabled) return row;
    const [updated] = await tx
      .update(reportSchedules)
      .set({
        enabled: command.enabled,
        nextRunAt: command.enabled
          ? nextScheduleOccurrence(recurrenceSchema.parse(row.recurrence), row.timezone, new Date())
          : null,
        updatedAt: new Date(Math.max(Date.now(), row.updatedAt.getTime() + 1)),
      })
      .where(and(eq(reportSchedules.companyId, context.companyId), eq(reportSchedules.id, row.id)))
      .returning();
    await audit(tx, context, row.id, command.enabled ? "enabled" : "disabled");
    return updated;
  });
}
export async function listReportSchedules(input: unknown, grant: ScheduleGrant) {
  const command = parseCommand(listSchedulesSchema, input);
  const context = await scheduleContext(grant, "list", command.templateId);
  const rows = await db
    .select()
    .from(reportSchedules)
    .where(
      and(
        eq(reportSchedules.companyId, context.companyId),
        eq(reportSchedules.templateId, command.templateId),
        command.after ? gt(reportSchedules.id, command.after) : undefined
      )
    )
    .orderBy(reportSchedules.id)
    .limit(command.limit + 1);
  return { items: rows.slice(0, command.limit), next: rows.length > command.limit ? rows[command.limit - 1].id : null };
}
