import { randomUUID } from "node:crypto";
import { and, eq, asc, desc, lte, or } from "drizzle-orm";
import { db } from "../../db";
import {
  reportDeliveries,
  reportDeliveryAttempts,
  reportRecipients,
  reportRuns,
  reportAuditEvents,
} from "@shared/schema";
import {
  DELIVERY_LIMITS as L,
  retryDeliverySchema,
  listDeliveriesSchema,
} from "@shared/reportBuilder/deliveryCommands";
import { loadReadableRun } from "./runAccess";
import { parseCommand, TemplateError } from "./templateAccess";
import { deliveryOwner, authorizeRecipientDelivery, type DeliveryGrant } from "./deliveryAccess";
import { assertDeliveryRunLocked } from "./deliveryQueue";
import { sha256 } from "./snapshotProvenance";
import type { ReportSendOutcome } from "./reportWhatsAppTransport";
type Delivery = typeof reportDeliveries.$inferSelect;
export interface DeliveryClaim {
  id: string;
  runId: string;
  token: string;
  attemptId: string;
  chatId: string;
  attemptNo: number;
}
type Tx = import("../../db").DatabaseOrTransaction;
async function lockedDelivery(tx: Tx, companyId: number, id: string, runId: string) {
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
async function lastAttempt(tx: Tx, row: Delivery) {
  const [attempt] = await tx
    .select()
    .from(reportDeliveryAttempts)
    .where(and(eq(reportDeliveryAttempts.companyId, row.companyId), eq(reportDeliveryAttempts.deliveryId, row.id)))
    .orderBy(desc(reportDeliveryAttempts.attemptNo))
    .limit(1);
  return attempt;
}
async function currentRecipient(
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
export async function claimReportDelivery(
  candidate: { id: string; runId: string },
  instanceId: string,
  grant: DeliveryGrant,
  expectedArtifactSha256: string
) {
  const companyId = deliveryOwner(grant);
  const loaded = await loadReadableRun(candidate.runId, grant, true);
  if (loaded.artifact.sha256 !== expectedArtifactSha256)
    throw new TemplateError("CONFLICT", "Artifact changed before upload");
  if (!instanceId.trim()) throw new TemplateError("NOT_READY", "Approved sender unavailable");
  return db.transaction(async (tx) => {
    await assertDeliveryRunLocked(tx, loaded, grant);
    const row = await lockedDelivery(tx, companyId, candidate.id, candidate.runId);
    const now = new Date();
    if (row.state !== "queued" || !row.nextAttemptAt || row.nextAttemptAt > now) return null;
    await currentRecipient(tx, row, loaded, grant);
    const prior = await lastAttempt(tx, row),
      attemptNo = (prior?.attemptNo ?? 0) + 1;
    if (attemptNo > L.maxAttempts || (prior && prior.outcome !== "failed"))
      throw new TemplateError("CONFLICT", "Delivery is not retryable");
    const senderSha256 = sha256(instanceId);
    const senderProofs = await tx
      .select({ metadata: reportAuditEvents.metadata })
      .from(reportAuditEvents)
      .where(
        and(
          eq(reportAuditEvents.companyId, companyId),
          eq(reportAuditEvents.entityType, "report-delivery"),
          eq(reportAuditEvents.entityId, row.id),
          eq(reportAuditEvents.action, "send-started")
        )
      )
      .limit(L.maxAttempts + 1);
    if (senderProofs.length !== attemptNo - 1 || senderProofs.some((p) => p.metadata.senderSha256 !== senderSha256))
      throw new TemplateError("CONFLICT", "Original approved sender changed");
    const token = randomUUID(),
      attemptId = randomUUID();
    await tx
      .insert(reportDeliveryAttempts)
      .values({ companyId, id: attemptId, deliveryId: row.id, attemptNo, outcome: "started", startedAt: now });
    await tx
      .update(reportDeliveries)
      .set({
        state: "sending",
        claimToken: token,
        claimExpiresAt: new Date(now.getTime() + L.leaseMs),
        nextAttemptAt: null,
        updatedAt: now,
      })
      .where(and(eq(reportDeliveries.companyId, companyId), eq(reportDeliveries.id, row.id)));
    await tx.insert(reportAuditEvents).values({
      companyId,
      entityType: "report-delivery",
      entityId: row.id,
      action: "send-started",
      actorId: grant.actorId,
      metadata: { attemptNo, senderSha256 },
    });
    return {
      id: row.id,
      runId: row.runId,
      token,
      attemptId,
      chatId: row.chatIdSnapshot,
      attemptNo,
    } satisfies DeliveryClaim;
  });
}
function assertCurrentAttempt(prior: typeof reportDeliveryAttempts.$inferSelect | undefined, claim: DeliveryClaim) {
  if (!prior || prior.id !== claim.attemptId || prior.attemptNo !== claim.attemptNo || prior.outcome !== "started")
    throw new TemplateError("CONFLICT", "Delivery attempt changed");
  return prior;
}
function assertValidOutcome(result: ReportSendOutcome): void {
  const valid =
    result.outcome === "accepted"
      ? /^[A-Za-z0-9_.:-]{6,160}$/.test(result.messageId)
      : /^[A-Z0-9_]{1,80}$/.test(result.code);
  if (!valid) throw new TemplateError("NOT_READY", "Invalid provider outcome");
}
export async function finishReportDelivery(claim: DeliveryClaim, result: ReportSendOutcome, grant: DeliveryGrant) {
  const companyId = deliveryOwner(grant);
  return db.transaction(async (tx) => {
    const row = await lockedDelivery(tx, companyId, claim.id, claim.runId);
    const [run] = await tx
      .select({ principal: reportRuns.principalUserId })
      .from(reportRuns)
      .where(and(eq(reportRuns.companyId, companyId), eq(reportRuns.id, row.runId)))
      .limit(1);
    if (run?.principal !== grant.actorId) throw new TemplateError("FORBIDDEN", "Delivery principal changed");
    if (row.state !== "sending" || row.claimToken !== claim.token)
      throw new TemplateError("CONFLICT", "Delivery claim lost");
    const prior = assertCurrentAttempt(await lastAttempt(tx, row), claim);
    const now = new Date();
    const outcome = result.outcome;
    assertValidOutcome(result);
    const messageId = outcome === "accepted" ? result.messageId : null;
    const errorCode = outcome === "accepted" ? null : result.code;
    await tx
      .update(reportDeliveryAttempts)
      .set({ outcome, providerMessageId: messageId, errorCode, finishedAt: now })
      .where(and(eq(reportDeliveryAttempts.companyId, companyId), eq(reportDeliveryAttempts.id, prior.id)));
    await tx
      .update(reportDeliveries)
      .set({
        state: outcome,
        providerMessageId: messageId,
        claimToken: null,
        claimExpiresAt: null,
        nextAttemptAt: null,
        updatedAt: now,
      })
      .where(and(eq(reportDeliveries.companyId, companyId), eq(reportDeliveries.id, row.id)));
    await tx.insert(reportAuditEvents).values({
      companyId,
      entityType: "report-delivery",
      entityId: row.id,
      action: "send-" + outcome,
      actorId: grant.actorId,
      metadata: { attemptNo: prior.attemptNo, errorCode },
    });
    return outcome;
  });
}
/** A crashed sender may already have uploaded. Never reclaim a sending lease. */
export async function expireReportDelivery(candidate: { id: string; runId: string }, grant: DeliveryGrant) {
  const companyId = deliveryOwner(grant);
  return db.transaction(async (tx) => {
    const row = await lockedDelivery(tx, companyId, candidate.id, candidate.runId);
    const [run] = await tx
      .select({ principal: reportRuns.principalUserId })
      .from(reportRuns)
      .where(and(eq(reportRuns.companyId, companyId), eq(reportRuns.id, row.runId)))
      .limit(1);
    if (run?.principal !== grant.actorId) throw new TemplateError("FORBIDDEN", "Delivery principal changed");
    if (row.state !== "sending" || !row.claimExpiresAt || row.claimExpiresAt > new Date()) return false;
    const prior = await lastAttempt(tx, row);
    if (!prior || prior.outcome !== "started") throw new TemplateError("CONFLICT", "Delivery attempt unavailable");
    const now = new Date();
    await tx
      .update(reportDeliveryAttempts)
      .set({ outcome: "uncertain", errorCode: "SEND_LEASE_EXPIRED", finishedAt: now })
      .where(and(eq(reportDeliveryAttempts.companyId, companyId), eq(reportDeliveryAttempts.id, prior.id)));
    await tx
      .update(reportDeliveries)
      .set({ state: "uncertain", claimToken: null, claimExpiresAt: null, nextAttemptAt: null, updatedAt: now })
      .where(and(eq(reportDeliveries.companyId, companyId), eq(reportDeliveries.id, row.id)));
    await tx.insert(reportAuditEvents).values({
      companyId,
      entityType: "report-delivery",
      entityId: row.id,
      action: "send-uncertain",
      actorId: grant.actorId,
      metadata: { attemptNo: prior.attemptNo, errorCode: "SEND_LEASE_EXPIRED" },
    });
    return true;
  });
}
export async function retryFailedReportDelivery(input: unknown, grant: DeliveryGrant) {
  const command = parseCommand(retryDeliverySchema, input),
    companyId = deliveryOwner(grant);
  const loaded = await loadReadableRun(command.runId, grant, true);
  if (
    typeof grant.canRetryDelivery !== "function" ||
    (await grant.canRetryDelivery(companyId, command.runId, command.deliveryId)) !== true
  )
    throw new TemplateError("FORBIDDEN", "Retry permission denied");
  return db.transaction(async (tx) => {
    await assertDeliveryRunLocked(tx, loaded, grant);
    const row = await lockedDelivery(tx, companyId, command.deliveryId, command.runId);
    await currentRecipient(tx, row, loaded, grant);
    const prior = await lastAttempt(tx, row);
    if (
      row.state !== "failed" ||
      !prior ||
      prior.outcome !== "failed" ||
      prior.attemptNo >= L.maxAttempts ||
      !prior.finishedAt
    )
      throw new TemplateError("CONFLICT", "Only definitively failed deliveries may be retried");
    const now = new Date(),
      nextAttemptAt = new Date(Math.max(now.getTime(), prior.finishedAt.getTime() + L.retryDelayMs));
    await tx
      .update(reportDeliveries)
      .set({ state: "queued", nextAttemptAt, updatedAt: now })
      .where(and(eq(reportDeliveries.companyId, companyId), eq(reportDeliveries.id, row.id)));
    await tx.insert(reportAuditEvents).values({
      companyId,
      entityType: "report-delivery",
      entityId: row.id,
      action: "retry-requested",
      actorId: grant.actorId,
      metadata: { attemptNo: prior.attemptNo + 1 },
    });
    return { id: row.id, state: "queued" as const, nextAttemptAt };
  });
}
export async function listReportDeliveries(input: unknown, grant: DeliveryGrant) {
  const command = parseCommand(listDeliveriesSchema, input),
    companyId = deliveryOwner(grant);
  await loadReadableRun(command.runId, grant, false);
  return db
    .select({
      id: reportDeliveries.id,
      recipientId: reportDeliveries.recipientId,
      state: reportDeliveries.state,
      providerMessageId: reportDeliveries.providerMessageId,
      updatedAt: reportDeliveries.updatedAt,
    })
    .from(reportDeliveries)
    .where(and(eq(reportDeliveries.companyId, companyId), eq(reportDeliveries.runId, command.runId)))
    .orderBy(reportDeliveries.id)
    .limit(L.recipients);
}
export async function listDueReportDeliveries(grant: DeliveryGrant) {
  const companyId = deliveryOwner(grant),
    now = new Date();
  return db
    .select({ id: reportDeliveries.id, runId: reportDeliveries.runId, state: reportDeliveries.state })
    .from(reportDeliveries)
    .innerJoin(
      reportRuns,
      and(eq(reportRuns.companyId, reportDeliveries.companyId), eq(reportRuns.id, reportDeliveries.runId))
    )
    .where(
      and(
        eq(reportDeliveries.companyId, companyId),
        eq(reportRuns.principalUserId, grant.actorId),
        or(
          and(eq(reportDeliveries.state, "queued"), lte(reportDeliveries.nextAttemptAt, now)),
          and(eq(reportDeliveries.state, "sending"), lte(reportDeliveries.claimExpiresAt, now))
        )
      )
    )
    .orderBy(asc(reportDeliveries.updatedAt), asc(reportDeliveries.id))
    .limit(L.batch);
}

/** Policy failure before an attempt starts: terminal block, never an upload. */
export async function blockQueuedDelivery(candidate: { id: string; runId: string }, grant: DeliveryGrant) {
  const companyId = deliveryOwner(grant);
  return db.transaction(async (tx) => {
    const row = await lockedDelivery(tx, companyId, candidate.id, candidate.runId);
    const [run] = await tx
      .select({ principal: reportRuns.principalUserId })
      .from(reportRuns)
      .where(and(eq(reportRuns.companyId, companyId), eq(reportRuns.id, row.runId)))
      .limit(1);
    if (run?.principal !== grant.actorId) throw new TemplateError("FORBIDDEN", "Delivery principal changed");
    if (row.state !== "queued") return false;
    await tx
      .update(reportDeliveries)
      .set({ state: "blocked", nextAttemptAt: null, updatedAt: new Date() })
      .where(and(eq(reportDeliveries.companyId, companyId), eq(reportDeliveries.id, row.id)));
    await tx.insert(reportAuditEvents).values({
      companyId,
      entityType: "report-delivery",
      entityId: row.id,
      actorId: grant.actorId,
      action: "delivery-blocked",
      metadata: { code: "DELIVERY_POLICY_CHANGED" },
    });
    return true;
  });
}
