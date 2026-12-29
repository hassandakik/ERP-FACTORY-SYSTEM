// Extracted from ./tradeSync.ts
import { and, eq, sql } from "drizzle-orm";
import { intercompanyAuditEvents, intercompanyTradeRevisions, intercompanyTrades } from "@shared/schema";
import { type DbTransaction } from "../../db";
import { fullPoCost } from "./payment-core/tradeRevisionMath";
import { postingDay, rejectEdit, validateRequestKey, type EditIdentity, type TradeData } from "./tradeSyncLoadTradeTx";

export async function beginRevisionTx(
  tx: DbTransaction,
  data: TradeData,
  input: {
    expectedVersion: number;
    requestKey: string;
    kind: "line_edit" | "shared_invoice_confirm" | "shared_invoice_reallocate" | "partial_return";
    actorUserId: string;
    initiatingCompanyId: number;
    postingDate: string;
    amountAfter: string;
    reason: string;
    evidence: Record<string, unknown>;
  }
) {
  if (data.trade.version !== input.expectedVersion)
    rejectEdit("A concurrent edit changed this trade; refresh before editing", "IC_EDIT_STALE_VERSION");
  const [revision] = await tx
    .insert(intercompanyTradeRevisions)
    .values({
      tradeId: data.trade.id,
      revisionNumber: data.trade.version + 1,
      kind: input.kind,
      requestKey: validateRequestKey(input.requestKey),
      actorUserId: input.actorUserId,
      initiatingCompanyId: input.initiatingCompanyId,
      postingDate: postingDay(input.postingDate),
      amountBefore: fullPoCost(data.destination.po).toFixed(2),
      amountAfter: input.amountAfter,
      reason: input.reason,
      evidence: input.evidence,
    })
    .returning();
  await tx.execute(sql`SELECT set_config('erp.ic_edit_revision', ${String(revision.id)}, true)`);
  return revision;
}
export async function completeRevisionTx(
  tx: DbTransaction,
  data: TradeData,
  id: number,
  cost: string,
  vouchers: number[],
  identity: EditIdentity,
  kind: string,
  details: Record<string, unknown>
) {
  const [updated] = await tx
    .update(intercompanyTrades)
    .set({ version: data.trade.version + 1 })
    .where(and(eq(intercompanyTrades.id, data.trade.id), eq(intercompanyTrades.version, data.trade.version)))
    .returning();
  if (!updated) rejectEdit("Trade version changed while posting");
  await tx
    .update(intercompanyTradeRevisions)
    .set({ state: "completed", completedAt: new Date(), postedVoucherIds: vouchers, amountAfter: cost })
    .where(eq(intercompanyTradeRevisions.id, id));
  await tx.insert(intercompanyAuditEvents).values({
    eventKey: "ic-trade-revision:" + id,
    relationshipId: data.trade.relationshipId,
    sourceCompanyId: data.trade.sourceCompanyId,
    actorUserId: identity.actorUserId,
    eventType: "linked-intercompany-cost-revision",
    sourceReference: "trade:" + data.trade.id + ":version:" + updated.version,
    payload: {
      kind,
      revisionId: id,
      voucherIds: vouchers,
      amountAfter: cost,
      initiatingCompanyId: identity.initiatingCompanyId,
      ...details,
    },
  });
  await tx.execute(sql.raw("SELECT set_config('erp.ic_edit_revision','',true)"));
  return updated.version;
}
