import { getDatabaseScopeRuntimeContext } from "../security/databaseScopeRuntimeContext";
import { loadReadableRun } from "./runAccess";
import { generatedStorageKey, verifyArtifactBytes, type ReportPrivateStore } from "./generatedArtifact";
import { REPORT_OUTPUT_LIMITS } from "@shared/reportBuilder/generationCommands";
import { TemplateError } from "./templateAccess";
import { ReportSourceError } from "@shared/reportBuilder/dataSources";
import { deliveryOwner, type DeliveryGrant } from "./deliveryAccess";
import { listPendingScheduledDeliveries, queueScheduledReportDelivery } from "./deliveryQueue";
import {
  listDueReportDeliveries,
  claimReportDelivery,
  finishReportDelivery,
  expireReportDelivery,
  blockQueuedDelivery,
} from "./deliveryAttempts";
import { sendReportWorkbook, type ApprovedReportSender } from "./reportWhatsAppTransport";
export interface ReportDeliveryAdapter {
  // Must resolve the explicitly approved sender for this company, never use
  // another company's credentials or an implicit backup account.
  resolveSender(companyId: number): Promise<ApprovedReportSender | null>;
}
export function reportDeliveryEnabled(env: NodeJS.ProcessEnv = process.env): boolean {
  return env.ENABLE_SCHEDULERS !== "false" && env.REPORT_BUILDER_DELIVERY_ENABLED === "true";
}
export function deliveryPolicyBlock(error: unknown): boolean {
  return (
    (error instanceof TemplateError || error instanceof ReportSourceError) &&
    ["FORBIDDEN", "ARCHIVED", "NOT_FOUND", "CONFLICT"].includes(error.code)
  );
}
export async function runReportDeliveryTick(
  grant: DeliveryGrant,
  store: ReportPrivateStore,
  adapter: ReportDeliveryAdapter,
  signal?: AbortSignal
) {
  const totals = { queued: 0, accepted: 0, failed: 0, uncertain: 0, blocked: 0, errors: 0 };
  if (!reportDeliveryEnabled()) return totals;
  const companyId = deliveryOwner(grant);
  if (getDatabaseScopeRuntimeContext()?.kind !== "tenant")
    throw new TemplateError("FORBIDDEN", "Delivery requires tenant scope");
  for (const run of await listPendingScheduledDeliveries(grant)) {
    if (signal?.aborted) break;
    try {
      totals.queued += (await queueScheduledReportDelivery(run.id, grant)).length;
    } catch {
      totals.errors++;
    }
  }
  for (const candidate of await listDueReportDeliveries(grant)) {
    if (signal?.aborted || !reportDeliveryEnabled()) break;
    if (candidate.state === "sending") {
      try {
        if (await expireReportDelivery(candidate, grant)) totals.uncertain++;
      } catch {
        totals.errors++;
      }
      continue;
    }
    let claim: Awaited<ReturnType<typeof claimReportDelivery>> = null;
    try {
      const loaded = await loadReadableRun(candidate.runId, grant, true);
      const { artifact, run } = loaded;
      if (run.mode === "preview" || run.state !== "validated" || run.principalUserId !== grant.actorId)
        throw new TemplateError("FORBIDDEN", "Report cannot be delivered");
      if (artifact.storageKey !== generatedStorageKey(companyId, run.id, artifact.id))
        throw new TemplateError("NOT_READY", "Artifact storage key invalid");
      const bytes = verifyArtifactBytes(
        await store.get({ companyId, key: artifact.storageKey, maxBytes: REPORT_OUTPUT_LIMITS.bytes }),
        artifact
      );
      const sender = await adapter.resolveSender(companyId);
      // No attempt is consumed when configuration or storage is unavailable.
      if (!sender?.enabled || !sender.credentials.instanceId || !sender.credentials.apiToken) {
        totals.errors++;
        continue;
      }
      if (signal?.aborted || !reportDeliveryEnabled()) break;
      claim = await claimReportDelivery(candidate, sender.credentials.instanceId, grant, artifact.sha256);
      if (!claim) continue;
      // After the durable attempt begins, every ambiguous exception is uncertain.
      const result =
        signal?.aborted || !reportDeliveryEnabled()
          ? { outcome: "failed" as const, code: "PREFLIGHT_REJECTED" }
          : await sendReportWorkbook(sender, {
              chatId: claim.chatId,
              bytes,
              sha256: artifact.sha256,
              filename: artifact.filename,
              reportingDate: String(run.snapshotMetadata.reportingDate),
            });
      totals[await finishReportDelivery(claim, result, grant)]++;
    } catch (error) {
      if (claim) {
        try {
          await finishReportDelivery(claim, { outcome: "uncertain", code: "SEND_OUTCOME_UNKNOWN" }, grant);
          totals.uncertain++;
        } catch {
          totals.errors++;
        } // Expiry recovery never resends an in-flight attempt.
      } else if (deliveryPolicyBlock(error)) {
        try {
          if (await blockQueuedDelivery(candidate, grant)) totals.blocked++;
        } catch {
          totals.errors++;
        }
      } else totals.errors++;
    }
  }
  return totals;
}
