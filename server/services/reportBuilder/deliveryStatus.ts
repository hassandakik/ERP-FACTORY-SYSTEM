import { and, eq, isNotNull, isNull, lte, or, asc, desc } from "drizzle-orm";
import { db } from "../../db";
import {
  reportDeliveries,
  reportRuns,
  reportRecipients,
  reportArtifacts,
  reportDeliveryAttempts,
  reportAuditEvents,
} from "@shared/schema";
import { deliveryOwner, authorizeRecipientDelivery, type DeliveryGrant } from "./deliveryAccess";
import { readReportHistory } from "./reportHistory";
import { automationEnabled } from "./automationGrant";
import { readReportDeliveryReceipt } from "./deliveryStatusTransport";
import { sha256 } from "./snapshotProvenance";
import type { ReportDeliveryAdapter } from "./deliveryWorker";

/** Reconcile at most five accepted uploads per principal/tick. State only moves
 * accepted -> delivered; all ambiguous cases stay accepted and cannot be resent.
 * External IO happens outside transactions, then a CAS fences stale results.
 */
export async function reconcileReportDeliveryStatuses(
  grant: DeliveryGrant,
  adapter: ReportDeliveryAdapter,
  signal?: AbortSignal
) {
  const totals = { checked: 0, delivered: 0, unavailable: 0 };
  if (!automationEnabled("delivery")) return totals;
  const companyId = deliveryOwner(grant);
  const due = await db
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
        eq(reportRuns.principalUserId, grant.actorId),
        eq(reportDeliveries.state, "accepted"),
        isNotNull(reportDeliveries.providerMessageId),
        or(isNull(reportDeliveries.nextAttemptAt), lte(reportDeliveries.nextAttemptAt, new Date()))
      )
    )
    .orderBy(asc(reportDeliveries.updatedAt), asc(reportDeliveries.id))
    .limit(5);
  for (const entry of due) {
    if (signal?.aborted || !automationEnabled("delivery")) break;
    const { delivery, run, recipient, artifact } = entry;
    let proved = false;
    try {
      await readReportHistory({ runId: run.id }, grant);
      await authorizeRecipientDelivery(grant, run, recipient);
      if (
        recipient.chatId !== delivery.chatIdSnapshot ||
        artifact.sha256 !== run.snapshotMetadata.artifactSha256 ||
        !delivery.providerMessageId
      ) {
        throw new Error("REPORT_RECEIPT_COMMITMENT_CHANGED");
      }
      const sender = await adapter.resolveSender(companyId);
      if (!sender?.enabled) throw new Error("REPORT_SENDER_UNAVAILABLE");
      const [attempt] = await db
        .select()
        .from(reportDeliveryAttempts)
        .where(and(eq(reportDeliveryAttempts.companyId, companyId), eq(reportDeliveryAttempts.deliveryId, delivery.id)))
        .orderBy(desc(reportDeliveryAttempts.attemptNo))
        .limit(1);
      const proofs = await db
        .select({ metadata: reportAuditEvents.metadata })
        .from(reportAuditEvents)
        .where(
          and(
            eq(reportAuditEvents.companyId, companyId),
            eq(reportAuditEvents.entityType, "report-delivery"),
            eq(reportAuditEvents.entityId, delivery.id),
            eq(reportAuditEvents.action, "send-started")
          )
        )
        .limit(4);
      const proof = proofs.filter((row) => row.metadata.attemptNo === attempt?.attemptNo);
      if (
        !attempt ||
        attempt.outcome !== "accepted" ||
        attempt.providerMessageId !== delivery.providerMessageId ||
        proof.length !== 1 ||
        proof[0].metadata.senderSha256 !== sha256(sender.credentials.instanceId)
      ) {
        throw new Error("REPORT_RECEIPT_SENDER_CHANGED");
      }
      proved = await readReportDeliveryReceipt(
        sender,
        {
          messageId: delivery.providerMessageId,
          chatId: delivery.chatIdSnapshot,
          filename: artifact.filename,
        },
        signal
      );
      if (proved) {
        await readReportHistory({ runId: run.id }, grant);
        await authorizeRecipientDelivery(grant, run, recipient);
        const currentSender = await adapter.resolveSender(companyId);
        if (!currentSender?.enabled || currentSender.credentials.instanceId !== sender.credentials.instanceId)
          proved = false;
      }
    } catch {
      proved = false;
      totals.unavailable++;
    }
    if (signal?.aborted || !automationEnabled("delivery")) break;
    await db.transaction(async (tx) => {
      const updated = await tx
        .update(reportDeliveries)
        .set({
          state: proved ? "delivered" : "accepted",
          updatedAt: new Date(),
          nextAttemptAt: proved ? null : new Date(Date.now() + 15 * 60000),
        })
        .where(
          and(
            eq(reportDeliveries.companyId, companyId),
            eq(reportDeliveries.id, delivery.id),
            eq(reportDeliveries.state, "accepted"),
            eq(reportDeliveries.updatedAt, delivery.updatedAt),
            eq(reportDeliveries.providerMessageId, delivery.providerMessageId!)
          )
        )
        .returning({ id: reportDeliveries.id });
      if (updated.length && proved) {
        await tx
          .insert(reportAuditEvents)
          .values({
            companyId,
            entityType: "report-delivery",
            entityId: delivery.id,
            action: "delivery-confirmed",
            actorId: grant.actorId,
            metadata: { evidence: "matching-provider-document-receipt" },
          });
        totals.delivered++;
      }
    });
    totals.checked++;
  }
  return totals;
}
