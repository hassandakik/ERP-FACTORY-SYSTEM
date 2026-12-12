import { and, eq } from "drizzle-orm";
import { db } from "../../../db";
import { reportDeliveries, reportRecipients, reportRuns, reportSchedules } from "@shared/schema";
import { getDatabaseScopeRuntimeContext } from "../../security/databaseScopeRuntimeContext";
import { getWaSettingsById } from "../../whatsappSettingsStore";
import { loadAutomationPolicyFile } from "./automationPolicyFile";
import { findAutomationRule, approvedRecipient, type AutomationPolicy } from "./automationPolicy";
import { TemplateError } from "../templateAccess";
import type { DeliveryGrant } from "./deliveryAccess";
import type { ReportRunGrant } from "./runAccess";
import type { ApprovedReportSender } from "./reportWhatsAppTransport";

export function automationEnabled(kind: "scheduler" | "delivery"): boolean {
  return (
    process.env.ENABLE_SCHEDULERS !== "false" &&
    process.env.REPORT_BUILDER_ENABLED === "true" &&
    process.env.REPORT_BUILDER_VALIDATED_OUTPUT_ENABLED === "true" &&
    (kind === "scheduler"
      ? process.env.REPORT_BUILDER_SCHEDULER_ENABLED
      : process.env.REPORT_BUILDER_DELIVERY_ENABLED) === "true"
  );
}
export async function configuredAutomationPolicy(): Promise<AutomationPolicy> {
  const root = process.env.REPORT_BUILDER_STORAGE_ROOT;
  if (!root) return { version: 1, owners: [] };
  try {
    return await loadAutomationPolicyFile(root);
  } catch {
    throw new TemplateError("NOT_READY", "Automation approval configuration unavailable");
  }
}
export async function resolveApprovedReportSender(companyId: number): Promise<ApprovedReportSender | null> {
  const scope = getDatabaseScopeRuntimeContext();
  if (!automationEnabled("delivery") || scope?.kind !== "tenant" || scope.companyId !== companyId) return null;
  const configured = (await configuredAutomationPolicy()).owners.find((owner) => owner.companyId === companyId)?.sender;
  if (!configured) return null;
  // Explicit operator-approved company association; no implicit id=1 fallback.
  const settings = await getWaSettingsById(configured.settingsId);
  if (
    !settings?.enabled ||
    settings.instanceId !== configured.instanceId ||
    !/^[A-Za-z0-9_-]{16,256}$/.test(settings.apiToken)
  )
    return null;
  return { enabled: true, credentials: { instanceId: settings.instanceId, apiToken: settings.apiToken } };
}
interface Access {
  actorId: string;
  ownerId: number;
  owner: (companyId: number) => Promise<boolean>;
  sourceCompany: (companyId: number) => Promise<boolean>;
}
type DeliveryInput = Parameters<DeliveryGrant["canDeliverReport"]>[0];
type ScheduledValidation = Parameters<NonNullable<ReportRunGrant["validateGenerated"]>>[0];

async function allSourceCompaniesAllowed(access: Access, ids: readonly number[]): Promise<boolean> {
  for (const id of ids) if (!(await access.sourceCompany(id))) return false;
  return true;
}
async function approvedTemplate(access: Access, templateId: string, versionId?: string): Promise<boolean> {
  if (!automationEnabled("scheduler") || !(await access.owner(access.ownerId))) return false;
  const policy = await configuredAutomationPolicy();
  const owner = policy.owners.find((candidate) => candidate.companyId === access.ownerId);
  const approved =
    owner?.grants.filter(
      (rule) =>
        rule.principalUserId === access.actorId &&
        rule.templateId === templateId &&
        (!versionId || rule.versionId === versionId) &&
        Date.parse(rule.expiresAt) > Date.now()
    ) ?? [];
  for (const rule of approved) if (await allSourceCompaniesAllowed(access, rule.sourceCompanyIds)) return true;
  return false;
}
async function canExecuteSchedule(
  access: Access,
  companyId: number,
  templateId: string,
  scheduleId: string
): Promise<boolean> {
  if (companyId !== access.ownerId || !automationEnabled("scheduler") || !(await access.owner(companyId))) return false;
  const [schedule] = await db
    .select()
    .from(reportSchedules)
    .where(
      and(
        eq(reportSchedules.companyId, companyId),
        eq(reportSchedules.id, scheduleId),
        eq(reportSchedules.templateId, templateId)
      )
    )
    .limit(1);
  return (
    !!schedule &&
    schedule.principalUserId === access.actorId &&
    (await approvedTemplate(access, templateId, schedule.versionId))
  );
}
async function canDeliverReport(access: Access, input: DeliveryInput): Promise<boolean> {
  if (input.companyId !== access.ownerId || !automationEnabled("delivery") || !(await access.owner(input.companyId)))
    return false;
  const rule = findAutomationRule(await configuredAutomationPolicy(), {
    companyId: access.ownerId,
    principalUserId: access.actorId,
    templateId: input.templateId,
    versionId: input.versionId,
    sourceCompanyIds: input.sourceCompanyIds,
  });
  if (!rule || !(await allSourceCompaniesAllowed(access, input.sourceCompanyIds))) return false;
  const [recipient] = await db
    .select()
    .from(reportRecipients)
    .where(and(eq(reportRecipients.companyId, access.ownerId), eq(reportRecipients.id, input.recipientId)))
    .limit(1);
  return (
    !!recipient &&
    recipient.enabled &&
    recipient.chatId === input.chatId &&
    approvedRecipient(rule, recipient.id, recipient.chatId, recipient.updatedAt.toISOString())
  );
}
async function canRetryDelivery(
  access: Access,
  companyId: number,
  runId: string,
  deliveryId: string
): Promise<boolean> {
  if (companyId !== access.ownerId || !automationEnabled("delivery") || !(await access.owner(companyId))) return false;
  const [result] = await db
    .select({ run: reportRuns, delivery: reportDeliveries })
    .from(reportDeliveries)
    .innerJoin(
      reportRuns,
      and(eq(reportRuns.companyId, reportDeliveries.companyId), eq(reportRuns.id, reportDeliveries.runId))
    )
    .where(
      and(
        eq(reportDeliveries.companyId, access.ownerId),
        eq(reportDeliveries.id, deliveryId),
        eq(reportDeliveries.runId, runId)
      )
    )
    .limit(1);
  const ids = result?.run.snapshotMetadata.companyIds;
  if (
    !result ||
    result.run.principalUserId !== access.actorId ||
    !Array.isArray(ids) ||
    ids.some((id) => typeof id !== "number")
  )
    return false;
  return canDeliverReport(access, {
    companyId,
    runId,
    templateId: result.run.templateId,
    versionId: result.run.versionId,
    sourceCompanyIds: ids,
    recipientId: result.delivery.recipientId,
    chatId: result.delivery.chatIdSnapshot,
  });
}
async function validateScheduled(access: Access, input: ScheduledValidation): Promise<boolean> {
  if (input.command.mode !== "scheduled" || !automationEnabled("scheduler") || !(await access.owner(access.ownerId)))
    return false;
  const ids = [...new Set(input.snapshot?.datasets.flatMap((dataset) => dataset.data.companyIds) ?? [])];
  const rule = findAutomationRule(await configuredAutomationPolicy(), {
    companyId: access.ownerId,
    principalUserId: access.actorId,
    templateId: input.command.templateId,
    versionId: input.command.versionId,
    sourceCompanyIds: ids,
  });
  return !!rule && (await allSourceCompaniesAllowed(access, ids));
}

/** Closures remain bound to one server-resolved owner/principal, never client scope. */
export function createAutomationAccess(access: Access) {
  return {
    approvedTemplate: (templateId: string, versionId?: string) => approvedTemplate(access, templateId, versionId),
    canExecuteSchedule: (companyId: number, templateId: string, scheduleId: string) =>
      canExecuteSchedule(access, companyId, templateId, scheduleId),
    canDeliverReport: (input: DeliveryInput) => canDeliverReport(access, input),
    canRetryDelivery: (companyId: number, runId: string, deliveryId: string) =>
      canRetryDelivery(access, companyId, runId, deliveryId),
    validateScheduled: (input: ScheduledValidation) => validateScheduled(access, input),
  };
}
