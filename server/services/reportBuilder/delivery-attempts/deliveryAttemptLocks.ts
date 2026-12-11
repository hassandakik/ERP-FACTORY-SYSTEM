// Extracted from ./deliveryAttempts.ts
import { and, eq, desc } from "drizzle-orm";
import { reportDeliveries, reportDeliveryAttempts, reportRecipients, reportAuditEvents } from "@shared/schema";
import type { loadReadableRun } from "../automation-grant/runAccess";
import { TemplateError } from "../templateAccess";
import { authorizeRecipientDelivery, type DeliveryGrant } from "../automation-grant/deliveryAccess";
type Delivery = typeof reportDeliveries.$inferSelect;
export type Tx = import("../../../db").DatabaseOrTransaction;
export async function lockedDelivery(tx: Tx, companyId: number, id: string, runId: string) {
  const [row] = await tx
    .select()
    .from(reportDeliveries)
    .where(
      and(eq(reportDeliveries.companyId, companyId), eq(reportDeliveries.id, id), eq(reportDeliveries.runId, runId))
    )
    .limit(1)
    .for("update");
  if (!row) throw new TemplateError("NOT_FOUND", "Delivery unavailable");
  return row;
}
export async function lastAttempt(tx: Tx, row: Delivery) {
  const [attempt] = await tx
    .select()
    .from(reportDeliveryAttempts)
    .where(and(eq(reportDeliveryAttempts.companyId, row.companyId), eq(reportDeliveryAttempts.deliveryId, row.id)))
    .orderBy(desc(reportDeliveryAttempts.attemptNo))
    .limit(1);
  return attempt;
}
export async function currentRecipient(
  tx: Tx,
  row: Delivery,
  loaded: Awaited<ReturnType<typeof loadReadableRun>>,
  grant: DeliveryGrant
) {
  const [recipient] = await tx
    .select()
    .from(reportRecipients)
    .where(and(eq(reportRecipients.companyId, row.companyId), eq(reportRecipients.id, row.recipientId)))
    .limit(1)
    .for("update");
  const proofs = await tx
    .select({ metadata: reportAuditEvents.metadata })
    .from(reportAuditEvents)
    .where(
      and(
        eq(reportAuditEvents.companyId, row.companyId),
        eq(reportAuditEvents.entityType, "report-delivery"),
        eq(reportAuditEvents.entityId, row.id),
        eq(reportAuditEvents.action, "queued")
      )
    )
    .limit(2);
  if (
    !recipient ||
    recipient.chatId !== row.chatIdSnapshot ||
    proofs.length !== 1 ||
    proofs[0].metadata.recipientRevision !== recipient.updatedAt.toISOString() ||
    proofs[0].metadata.artifactSha256 !== loaded.artifact.sha256
  )
    throw new TemplateError("FORBIDDEN", "Recipient approval or artifact changed");
  await authorizeRecipientDelivery(grant, loaded.run, recipient);
  return recipient;
}
