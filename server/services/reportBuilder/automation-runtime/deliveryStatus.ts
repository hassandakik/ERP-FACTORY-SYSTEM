import { and, eq, isNotNull, isNull, lte, or, asc, desc } from "drizzle-orm";
import { db } from "../../../db";
import {
  reportDeliveries,
  reportRuns,
  reportRecipients,
  reportArtifacts,
  reportDeliveryAttempts,
  reportAuditEvents,
} from "@shared/schema";
import { deliveryOwner, authorizeRecipientDelivery, type DeliveryGrant } from "../automation-grant/deliveryAccess";
import { readReportHistory } from "../reportHistory";
import { automationEnabled } from "../automation-grant/automationGrant";
import { readReportDeliveryReceipt } from "./deliveryStatusTransport";
import { sha256 } from "../automation-grant/snapshotProvenance";
import type { ReportDeliveryAdapter } from "./deliveryWorker";
import type { ApprovedReportSender } from "../automation-grant/reportWhatsAppTransport";
import { defined } from "@shared/defined";

function listAcceptedReceipts(companyId: number, actorId: string) {
  return db
    .select({ delivery: reportDeliveries, run: reportRuns, recipient: reportRecipients, artifact: reportArtifacts })
    .from(reportDeliveries)
    .innerJoin(
      reportRuns,
      and(eq(reportRuns.companyId, reportDeliveries.companyId), eq(reportRuns.id, reportDeliveries.runId))
    )
    .innerJoin(
      reportRecipients,
      and(
        eq(reportRecipients.companyId, reportDeliveries.companyId),
        eq(reportRecipients.id, reportDeliveries.recipientId)
      )
    )
    .innerJoin(
      reportArtifacts,
      and(eq(reportArtifacts.companyId, reportRuns.companyId), eq(reportArtifacts.id, reportRuns.artifactId))
    )
    .where(
      and(
        eq(reportDeliveries.companyId, companyId),
        eq(reportRuns.principalUserId, actorId),
        eq(reportDeliveries.state, "accepted"),
        isNotNull(reportDeliveries.providerMessageId),
        or(isNull(reportDeliveries.nextAttemptAt), lte(reportDeliveries.nextAttemptAt, new Date()))
      )
    )
    .orderBy(asc(reportDeliveries.updatedAt), asc(reportDeliveries.id))
    .limit(5);
}
type ReceiptEntry = Awaited<ReturnType<typeof listAcceptedReceipts>>[number];
interface ReceiptContext {
  companyId: number;
  grant: DeliveryGrant;
  adapter: ReportDeliveryAdapter;
  signal?: AbortSignal;
}

async function assertReceiptCommitment(entry: ReceiptEntry, grant: DeliveryGrant): Promise<void> {
  await readReportHistory({ runId: entry.run.id }, grant);
  await authorizeRecipientDelivery(grant, entry.run, entry.recipient);
  if (
    entry.recipient.chatId !== entry.delivery.chatIdSnapshot ||
    entry.artifact.sha256 !== entry.run.snapshotMetadata.artifactSha256 ||
    !entry.delivery.providerMessageId
  ) {
    throw new Error("REPORT_RECEIPT_COMMITMENT_CHANGED");
  }
}
async function assertReceiptSender(
  entry: ReceiptEntry,
  sender: ApprovedReportSender,
  companyId: number
): Promise<void> {
  const [attempt] = await db
    .select()
    .from(reportDeliveryAttempts)
    .where(
      and(eq(reportDeliveryAttempts.companyId, companyId), eq(reportDeliveryAttempts.deliveryId, entry.delivery.id))
    )
    .orderBy(desc(reportDeliveryAttempts.attemptNo))
    .limit(1);
  const proofs = await db
    .select({ metadata: reportAuditEvents.metadata })
    .from(reportAuditEvents)
    .where(
      and(
        eq(reportAuditEvents.companyId, companyId),
        eq(reportAuditEvents.entityType, "report-delivery"),
        eq(reportAuditEvents.entityId, entry.delivery.id),
        eq(reportAuditEvents.action, "send-started")
      )
    )
    .limit(4);
  const proof = proofs.filter((row) => row.metadata.attemptNo === attempt?.attemptNo);
  if (
    !attempt ||
    attempt.outcome !== "accepted" ||
    attempt.providerMessageId !== entry.delivery.providerMessageId ||
    proof.length !== 1 ||
    proof[0].metadata.senderSha256 !== sha256(sender.credentials.instanceId)
  ) {
    throw new Error("REPORT_RECEIPT_SENDER_CHANGED");
  }
}
async function proveAcceptedDelivery(entry: ReceiptEntry, context: ReceiptContext): Promise<boolean> {
  await assertReceiptCommitment(entry, context.grant);
  const sender = await context.adapter.resolveSender(context.companyId);
  if (!sender?.enabled) throw new Error("REPORT_SENDER_UNAVAILABLE");
  await assertReceiptSender(entry, sender, context.companyId);
  const proved = await readReportDeliveryReceipt(
    sender,
    {
      messageId: defined(entry.delivery.providerMessageId, "provider message id"),
      chatId: entry.delivery.chatIdSnapshot,
      filename: entry.artifact.filename,
    },
    context.signal
  );
  if (!proved) return false;
  await assertReceiptCommitment(entry, context.grant);
  const current = await context.adapter.resolveSender(context.companyId);
  return !!current?.enabled && current.credentials.instanceId === sender.credentials.instanceId;
}

async function commitReceiptOutcome(entry: ReceiptEntry, context: ReceiptContext, proved: boolean): Promise<boolean> {
  return db.transaction(async (tx) => {
    const updated = await tx
      .update(reportDeliveries)
      .set({
        state: proved ? "delivered" : "accepted",
        updatedAt: new Date(),
        nextAttemptAt: proved ? null : new Date(Date.now() + 15 * 60000),
      })
      .where(
        and(
          eq(reportDeliveries.companyId, context.companyId),
          eq(reportDeliveries.id, entry.delivery.id),
          eq(reportDeliveries.state, "accepted"),
          eq(reportDeliveries.updatedAt, entry.delivery.updatedAt),
          eq(reportDeliveries.providerMessageId, defined(entry.delivery.providerMessageId, "provider message id"))
        )
      )
      .returning({ id: reportDeliveries.id });
    if (!updated.length || !proved) return false;
    await tx.insert(reportAuditEvents).values({
      companyId: context.companyId,
      entityType: "report-delivery",
      entityId: entry.delivery.id,
      action: "delivery-confirmed",
      actorId: context.grant.actorId,
      metadata: { evidence: "matching-provider-document-receipt" },
    });
    return true;
  });
}

/** External receipt IO is outside transactions. Only exact, reauthorized receipts
 * may advance accepted -> delivered; ambiguous results stay accepted, never retryable.
 */
export async function reconcileReportDeliveryStatuses(
  grant: DeliveryGrant,
  adapter: ReportDeliveryAdapter,
  signal?: AbortSignal
) {
  const totals = { checked: 0, delivered: 0, unavailable: 0 };
  if (!automationEnabled("delivery")) return totals;
  const context: ReceiptContext = { companyId: deliveryOwner(grant), grant, adapter, signal };
  for (const entry of await listAcceptedReceipts(context.companyId, grant.actorId)) {
    if (signal?.aborted || !automationEnabled("delivery")) break;
    let proved = false;
    try {
      proved = await proveAcceptedDelivery(entry, context);
    } catch {
      totals.unavailable++;
    }
    if (signal?.aborted || !automationEnabled("delivery")) break;
    if (await commitReceiptOutcome(entry, context, proved)) totals.delivered++;
    totals.checked++;
  }
  return totals;
}
