import { isReportChatId } from "../../../../shared/reportBuilder/chatIdentity.ts";
import { getDatabaseScopeRuntimeContext } from "../../security/databaseScopeRuntimeContext";
import { assertIndependentReportTransaction } from "../source-engine/sourceEngine";
import { TemplateError } from "../templateAccess";
import type { ReportRunGrant } from "./runAccess";
import type { reportRecipients, reportRuns } from "@shared/schema";
export type Recipient = typeof reportRecipients.$inferSelect;
export type DeliveryRun = typeof reportRuns.$inferSelect;
export interface DeliveryGrant extends ReportRunGrant {
  canManageRecipient(
    action: "list" | "create" | "enable" | "disable",
    companyId: number,
    recipientId?: string
  ): Promise<boolean>;
  canConfigureRecipients(companyId: number, templateId: string, scheduleId: string): Promise<boolean>;
  // Includes explicit recipient/recipient audience authorization for every
  // source company, report version, data sensitivity and channel.
  canDeliverReport(input: {
    companyId: number;
    runId: string;
    templateId: string;
    versionId: string;
    sourceCompanyIds: readonly number[];
    recipientId: string;
    chatId: string;
  }): Promise<boolean>;
  canRetryDelivery(companyId: number, runId: string, deliveryId: string): Promise<boolean>;
}
export function deliveryOwner(grant: DeliveryGrant) {
  assertIndependentReportTransaction();
  const scope = getDatabaseScopeRuntimeContext();
  if (!scope || scope.kind !== "tenant" || !grant || typeof grant.actorId !== "string" || !grant.actorId.trim())
    throw new TemplateError("FORBIDDEN", "Report delivery tenant required");
  return scope.companyId;
}
export async function requireRecipientGrant(
  grant: DeliveryGrant,
  action: Parameters<DeliveryGrant["canManageRecipient"]>[0],
  companyId: number,
  id?: string
) {
  if (
    typeof grant.canManageRecipient !== "function" ||
    (await grant.canManageRecipient(action, companyId, id)) !== true
  )
    throw new TemplateError("FORBIDDEN", "Recipient permission denied");
}
const denyRecipient = (): never => {
  throw new TemplateError("FORBIDDEN", "Report recipient not authorized");
};

function deliverySourceCompanies(run: DeliveryRun, actorId: string): number[] {
  if (run.mode === "preview" || run.state !== "validated" || !run.artifactId || run.principalUserId !== actorId) {
    return denyRecipient();
  }
  const ids = run.snapshotMetadata.companyIds;
  if (!Array.isArray(ids) || ids.some((id) => !Number.isSafeInteger(id) || id <= 0)) return denyRecipient();
  return ids;
}

function approvedRecipientIdentity(run: DeliveryRun, recipient: Recipient): boolean {
  return (
    recipient.companyId === run.companyId &&
    recipient.enabled &&
    isReportChatId(recipient.chatId) &&
    recipient.chatId.endsWith("@g.us") === (recipient.kind === "group")
  );
}

export async function authorizeRecipientDelivery(grant: DeliveryGrant, run: DeliveryRun, recipient: Recipient) {
  const ids = deliverySourceCompanies(run, grant.actorId);
  if (!approvedRecipientIdentity(run, recipient) || typeof grant.canDeliverReport !== "function")
    return denyRecipient();
  const authorized = await grant.canDeliverReport({
    companyId: run.companyId,
    runId: run.id,
    templateId: run.templateId,
    versionId: run.versionId,
    sourceCompanyIds: ids,
    recipientId: recipient.id,
    chatId: recipient.chatId,
  });
  if (authorized !== true) return denyRecipient();
}
