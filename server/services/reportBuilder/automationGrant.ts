import { and, eq } from "drizzle-orm";
import { db } from "../../db";
import { reportDeliveries, reportRecipients, reportRuns, reportSchedules } from "@shared/schema";
import { getDatabaseScopeRuntimeContext } from "../security/databaseScopeRuntimeContext";
import { getWaSettingsById } from "../whatsappSettingsStore";
import { loadAutomationPolicyFile } from "./automationPolicyFile";
import { findAutomationRule, approvedRecipient, type AutomationPolicy } from "./automationPolicy";
import { TemplateError } from "./templateAccess";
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
  // The settings table is global. This explicit, operator-approved association
  // replaces any implicit id=1 fallback; an instance change must be reapproved.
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
export function createAutomationAccess(access: Access) {
  const { actorId, ownerId, owner, sourceCompany } = access;
  async function approvedTemplate(templateId: string, versionId?: string): Promise<boolean> {
    if (!automationEnabled("scheduler") || !(await owner(ownerId))) return false;
    const policy = await configuredAutomationPolicy();
    const approved =
      policy.owners
        .find((candidate) => candidate.companyId === ownerId)
        ?.grants.filter(
          (rule) =>
            rule.principalUserId === actorId &&
            rule.templateId === templateId &&
            (!versionId || rule.versionId === versionId) &&
            Date.parse(rule.expiresAt) > Date.now()
        ) ?? [];
    for (const rule of approved) {
      let allowed = true;
      for (const companyId of rule.sourceCompanyIds)
        if (!(await sourceCompany(companyId))) {
          allowed = false;
          break;
        }
      if (allowed) return true;
    }
    return false;
  }
  const canExecuteSchedule: NonNullable<ReportRunGrant["canExecuteSchedule"]> = async (
    companyId,
    templateId,
    scheduleId
  ) => {
    if (companyId !== ownerId || !automationEnabled("scheduler") || !(await owner(companyId))) return false;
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
      !!schedule && schedule.principalUserId === actorId && (await approvedTemplate(templateId, schedule.versionId))
    );
  };
  const canDeliverReport: DeliveryGrant["canDeliverReport"] = async (input) => {
    if (input.companyId !== ownerId || !automationEnabled("delivery") || !(await owner(input.companyId))) return false;
    const rule = findAutomationRule(await configuredAutomationPolicy(), {
      companyId: ownerId,
      principalUserId: actorId,
      templateId: input.templateId,
      versionId: input.versionId,
      sourceCompanyIds: input.sourceCompanyIds,
    });
    if (!rule) return false;
    for (const id of input.sourceCompanyIds) if (!(await sourceCompany(id))) return false;
    const [recipient] = await db
      .select()
      .from(reportRecipients)
      .where(and(eq(reportRecipients.companyId, ownerId), eq(reportRecipients.id, input.recipientId)))
      .limit(1);
    return (
      !!recipient &&
      recipient.enabled &&
      recipient.chatId === input.chatId &&
      approvedRecipient(rule, recipient.id, recipient.chatId, recipient.updatedAt.toISOString())
    );
  };
  const canRetryDelivery: DeliveryGrant["canRetryDelivery"] = async (companyId, runId, deliveryId) => {
    if (companyId !== ownerId || !automationEnabled("delivery") || !(await owner(companyId))) return false;
    const [result] = await db
      .select({ run: reportRuns, delivery: reportDeliveries })
      .from(reportDeliveries)
      .innerJoin(
        reportRuns,
        and(eq(reportRuns.companyId, reportDeliveries.companyId), eq(reportRuns.id, reportDeliveries.runId))
      )
      .where(
        and(
          eq(reportDeliveries.companyId, ownerId),
          eq(reportDeliveries.id, deliveryId),
          eq(reportDeliveries.runId, runId)
        )
      )
      .limit(1);
    const ids = result?.run.snapshotMetadata.companyIds;
    if (
      !result ||
      result.run.principalUserId !== actorId ||
      !Array.isArray(ids) ||
      ids.some((id) => typeof id !== "number")
    )
      return false;
    return canDeliverReport({
      companyId,
      runId,
      templateId: result.run.templateId,
      versionId: result.run.versionId,
      sourceCompanyIds: ids,
      recipientId: result.delivery.recipientId,
      chatId: result.delivery.chatIdSnapshot,
    });
  };
  async function validateScheduled(
    input: Parameters<NonNullable<ReportRunGrant["validateGenerated"]>>[0]
  ): Promise<boolean> {
    if (input.command.mode !== "scheduled" || !automationEnabled("scheduler") || !(await owner(ownerId))) return false;
    const companyIds = [...new Set(input.snapshot?.datasets.flatMap((dataset) => dataset.data.companyIds) ?? [])];
    const rule = findAutomationRule(await configuredAutomationPolicy(), {
      companyId: ownerId,
      principalUserId: actorId,
      templateId: input.command.templateId,
      versionId: input.command.versionId,
      sourceCompanyIds: companyIds,
    });
    if (!rule) return false;
    for (const id of companyIds) if (!(await sourceCompany(id))) return false;
    return true;
  }
  return { approvedTemplate, canExecuteSchedule, canDeliverReport, canRetryDelivery, validateScheduled };
}
