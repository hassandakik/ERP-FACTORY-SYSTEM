import { getDatabaseScopeRuntimeContext } from "../../security/databaseScopeRuntimeContext";
import { loadReadableRun } from "../automation-grant/runAccess";
import { generatedStorageKey, verifyArtifactBytes, type ReportPrivateStore } from "../automation-grant/generatedArtifact";
import { REPORT_OUTPUT_LIMITS } from "@shared/reportBuilder/generationCommands";
import { TemplateError } from "../templateAccess";
import { ReportSourceError } from "@shared/reportBuilder/dataSources";
import { deliveryOwner, type DeliveryGrant } from "../automation-grant/deliveryAccess";
import { listPendingScheduledDeliveries, queueScheduledReportDelivery } from "../delivery-queue/deliveryQueue";
import {
  listDueReportDeliveries,
  claimReportDelivery,
  finishReportDelivery,
  expireReportDelivery,
  blockQueuedDelivery,
  type DeliveryClaim,
} from "../delivery-attempts/deliveryAttempts";
import { sendReportWorkbook, type ApprovedReportSender } from "../automation-grant/reportWhatsAppTransport";

export interface ReportDeliveryAdapter {
  // Only the explicitly approved company sender; never an implicit backup account.
  resolveSender(companyId: number): Promise<ApprovedReportSender | null>;
}
interface DeliveryContext {
  companyId: number;
  grant: DeliveryGrant;
  store: ReportPrivateStore;
  adapter: ReportDeliveryAdapter;
  signal?: AbortSignal;
}
type DeliveryCandidate = Awaited<ReturnType<typeof listDueReportDeliveries>>[number];
const deliveryTotals = () => ({ queued: 0, accepted: 0, failed: 0, uncertain: 0, blocked: 0, errors: 0 });
type DeliveryTotals = ReturnType<typeof deliveryTotals>;
export function reportDeliveryEnabled(env: NodeJS.ProcessEnv = process.env): boolean {
  return env.ENABLE_SCHEDULERS !== "false" && env.REPORT_BUILDER_DELIVERY_ENABLED === "true";
}
export function deliveryPolicyBlock(error: unknown): boolean {
  return (
    (error instanceof TemplateError || error instanceof ReportSourceError) &&
    ["FORBIDDEN", "ARCHIVED", "NOT_FOUND", "CONFLICT"].includes(error.code)
  );
}
const stopped = (context: DeliveryContext) => context.signal?.aborted || !reportDeliveryEnabled();

async function queuePendingReports(context: DeliveryContext, totals: DeliveryTotals): Promise<void> {
  for (const run of await listPendingScheduledDeliveries(context.grant)) {
    if (stopped(context)) break;
    try {
      totals.queued += (await queueScheduledReportDelivery(run.id, context.grant)).length;
    } catch {
      totals.errors++;
    }
  }
}
async function expireSendingDelivery(candidate: DeliveryCandidate, context: DeliveryContext, totals: DeliveryTotals) {
  try {
    if (await expireReportDelivery(candidate, context.grant)) totals.uncertain++;
  } catch {
    totals.errors++;
  }
}
async function readDeliverableWorkbook(candidate: DeliveryCandidate, context: DeliveryContext) {
  const { artifact, run } = await loadReadableRun(candidate.runId, context.grant, true);
  if (run.mode === "preview" || run.state !== "validated" || run.principalUserId !== context.grant.actorId)
    throw new TemplateError("FORBIDDEN", "Report cannot be delivered");
  if (artifact.storageKey !== generatedStorageKey(context.companyId, run.id, artifact.id))
    throw new TemplateError("NOT_READY", "Artifact storage key invalid");
  const bytes = verifyArtifactBytes(
    await context.store.get({
      companyId: context.companyId,
      key: artifact.storageKey,
      maxBytes: REPORT_OUTPUT_LIMITS.bytes,
    }),
    artifact
  );
  return { artifact, run, bytes };
}

/** A started upload may already have reached the provider. Never reclaim or resend it. */
async function recordDeliveryFailure(
  error: unknown,
  candidate: DeliveryCandidate,
  claim: DeliveryClaim | null,
  context: DeliveryContext,
  totals: DeliveryTotals
): Promise<void> {
  try {
    if (claim) {
      await finishReportDelivery(claim, { outcome: "uncertain", code: "SEND_OUTCOME_UNKNOWN" }, context.grant);
      totals.uncertain++;
    } else if (deliveryPolicyBlock(error)) {
      if (await blockQueuedDelivery(candidate, context.grant)) totals.blocked++;
    } else totals.errors++;
  } catch {
    totals.errors++;
  }
}

async function processQueuedDelivery(candidate: DeliveryCandidate, context: DeliveryContext, totals: DeliveryTotals) {
  let claim: DeliveryClaim | null = null;
  try {
    const { artifact, run, bytes } = await readDeliverableWorkbook(candidate, context);
    const sender = await context.adapter.resolveSender(context.companyId);
    // Missing configuration or storage consumes no delivery attempt.
    if (!sender?.enabled || !sender.credentials.instanceId || !sender.credentials.apiToken) {
      totals.errors++;
      return;
    }
    if (stopped(context)) return;
    claim = await claimReportDelivery(candidate, sender.credentials.instanceId, context.grant, artifact.sha256);
    if (!claim) return;
    const outcome = stopped(context)
      ? { outcome: "failed" as const, code: "PREFLIGHT_REJECTED" }
      : await sendReportWorkbook(sender, {
          chatId: claim.chatId,
          bytes,
          sha256: artifact.sha256,
          filename: artifact.filename,
          reportingDate: String(run.snapshotMetadata.reportingDate),
        });
    totals[await finishReportDelivery(claim, outcome, context.grant)]++;
  } catch (error) {
    await recordDeliveryFailure(error, candidate, claim, context, totals);
  }
}

export async function runReportDeliveryTick(
  grant: DeliveryGrant,
  store: ReportPrivateStore,
  adapter: ReportDeliveryAdapter,
  signal?: AbortSignal
) {
  const totals = deliveryTotals();
  if (!reportDeliveryEnabled()) return totals;
  const companyId = deliveryOwner(grant);
  if (getDatabaseScopeRuntimeContext()?.kind !== "tenant")
    throw new TemplateError("FORBIDDEN", "Delivery requires tenant scope");
  const context: DeliveryContext = { companyId, grant, store, adapter, signal };
  await queuePendingReports(context, totals);
  for (const candidate of await listDueReportDeliveries(grant)) {
    if (stopped(context)) break;
    if (candidate.state === "sending") await expireSendingDelivery(candidate, context, totals);
    else await processQueuedDelivery(candidate, context, totals);
  }
  return totals;
}
