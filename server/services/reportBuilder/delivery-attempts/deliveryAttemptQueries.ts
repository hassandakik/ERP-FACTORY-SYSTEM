// Extracted from ./deliveryAttempts.ts
import { and, eq, asc, lte, or } from "drizzle-orm";
import { db } from "../../../db";
import { reportDeliveries, reportRuns } from "@shared/schema";
import { DELIVERY_LIMITS as L, listDeliveriesSchema } from "@shared/reportBuilder/deliveryCommands";
import { loadReadableRun } from "../automation-grant/runAccess";
import { parseCommand } from "../templateAccess";
import { deliveryOwner, type DeliveryGrant } from "../automation-grant/deliveryAccess";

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
