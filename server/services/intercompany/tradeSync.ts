import { resolveLinkedProductPair } from "./trade-sync/resolveLinkedProductPair";
import { auditDigest } from "./cutoverAuditJson";
import type Decimal from "decimal.js";
/** Phase 3: atomically mirror source/destination PO pricing, and append adjustment journals. */
import { and, eq, sql } from "drizzle-orm";
import { intercompanyAuditEvents, intercompanyTradeRevisions, intercompanyTrades, poLineItems } from "@shared/schema";
import { db, type DbTransaction } from "../../db";
import { MoneyDecimal, sumMoney } from "../../lib/money";
import { cents, fullPoCost, lineTotal } from "./payment-core/tradeRevisionMath";
import { releaseEditOverallocationTx } from "./payment-core/paymentAllocationCore";
import {
  IMPORT_LOCK,
  loadTradeTx,
  postingDay,
  rejectEdit,
  validateRequestKey,
  withTradeScope,
  type EditIdentity,
  type LinkedTradeEditInput,
  type TradeData,
} from "./tradeSyncLoadTradeTx";
import { applyCostDeltasTx } from "./tradeSyncApplyCostDeltasTx";
import { assertTradeAccess, requireUnreceived } from "./tradeSyncHelpers";
export { assertTradeAccess, requireUnreceived, getTradeDetail } from "./tradeSyncHelpers";
export {
  IntercompanyEditError,
  isNettedIntercompanyTradeTx,
  loadTradeTx,
  postingDay,
  rejectEdit,
  validateRequestKey,
  withTradeScope,
} from "./tradeSyncLoadTradeTx";
export type { EditIdentity, LinkedLineEdit, LinkedTradeEditInput, TradeData } from "./tradeSyncLoadTradeTx";
export { applyCostDeltasTx } from "./tradeSyncApplyCostDeltasTx";
export async function beginRevisionTx(
  tx: DbTransaction,
  data: TradeData,
  input: {
    expectedVersion: number;
    requestKey: string;
    kind: "line_edit" | "shared_invoice_confirm" | "shared_invoice_reallocate";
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
type LinkedProductReplacement = {
  lineLinkId: number;
  sourceId: number;
  destId: number;
  sourceBeforeId: number | null;
  destBeforeId: number | null;
  sourceAfterId: number;
  destAfterId: number;
  sourceBeforeName: string;
  destBeforeName: string;
  newName: string;
};
type LinkedLineUpdate = {
  sourceId: number;
  destId: number;
  quantity: string;
  rate: string;
  lineTotal: string;
  itemName: string;
};
/** Line prices can be edited from either involved company, with a mandatory version check. */
export async function editLinkedTrade(input: LinkedTradeEditInput, identity: EditIdentity) {
  const trade = await assertTradeAccess(input.tradeId, identity);
  postingDay(input.postingDate);
  validateRequestKey(input.requestKey);
  if (
    !Number.isSafeInteger(input.expectedVersion) ||
    input.expectedVersion < 1 ||
    !input.reason?.trim() ||
    input.reason.length > 1000 ||
    !Array.isArray(input.lines) ||
    input.lines.length === 0 ||
    input.lines.length > 3000
  ) {
    rejectEdit("Complete linked lines, an expected version and a reason are required", "IC_EDIT_INPUT", 422);
  }
  const replacementRequested = input.lines.some((line) => line.replacementStockItemId !== undefined);
  const replacementFingerprint = replacementRequested ? auditDigest(input) : null;
  return withTradeScope(identity, [trade.sourceCompanyId, trade.destinationCompanyId], () =>
    db.transaction(async (tx) => {
      await tx.execute(sql`SELECT pg_advisory_xact_lock(${IMPORT_LOCK}, ${trade.sourceCompanyId})`);
      const [duplicate] = await tx
        .select()
        .from(intercompanyTradeRevisions)
        .where(eq(intercompanyTradeRevisions.requestKey, input.requestKey));
      if (duplicate) {
        if (
          duplicate.tradeId !== input.tradeId ||
          duplicate.kind !== "line_edit" ||
          duplicate.state !== "completed" ||
          (duplicate.evidence as { historicalAdjustment?: boolean }).historicalAdjustment
        ) {
          rejectEdit("Request key was used for another edit", "IC_EDIT_REPLAY");
        }
        const saved = (duplicate.evidence as { replacementFingerprint?: string | null }).replacementFingerprint ?? null;
        if (saved !== replacementFingerprint)
          rejectEdit("Request key was used for another product change", "IC_EDIT_REPLAY");
        return {
          tradeId: input.tradeId,
          revisionId: duplicate.id,
          version: duplicate.revisionNumber,
          landedCost: duplicate.amountAfter,
          replayed: true,
        };
      }
      const data = await loadTradeTx(tx, input.tradeId);
      requireUnreceived(data);
      if (data.trade.version !== input.expectedVersion)
        rejectEdit("Another edit changed this trade; refresh", "IC_EDIT_STALE_VERSION");
      if (
        input.lines.length !== data.links.length ||
        new Set(input.lines.map((l) => l.lineLinkId)).size !== input.lines.length
      ) {
        rejectEdit("Submit every linked row exactly once", "IC_EDIT_LINES", 422);
      }
      const src = new Map(data.source.flatMap((g) => g.lines.map((l) => [l.id, l] as const)));
      const dst = new Map(data.destination.lines.map((l) => [l.id, l] as const));
      const link = new Map(data.links.map((l) => [l.id, l] as const));
      const goodsByPo = new Map<number, Decimal>();
      const productReplacements: LinkedProductReplacement[] = [];
      const updates: LinkedLineUpdate[] = [];
      let changed = false;
      for (const edited of input.lines) {
        const paired = link.get(edited.lineLinkId);
        if (!paired) rejectEdit("Line is not part of this trade", "IC_EDIT_LINES", 422);
        const a = src.get(paired.sourceLineId),
          c = dst.get(paired.destinationLineId);
        if (
          !a ||
          !c ||
          !new MoneyDecimal(String(a.quantity)).eq(new MoneyDecimal(String(c.quantity))) ||
          cents(a.rate).toFixed(2) !== cents(c.rate).toFixed(2) ||
          cents(a.lineTotal).toFixed(2) !== cents(c.lineTotal).toFixed(2)
        ) {
          rejectEdit("Existing source and destination lines disagree; investigation required");
        }
        if (!edited.itemName?.trim() || edited.itemName.length > 300)
          rejectEdit("Invalid item description", "IC_EDIT_INPUT", 422);
        let replacementName = edited.itemName.trim();
        if (edited.replacementStockItemId !== undefined) {
          const pair = await resolveLinkedProductPair(
            tx,
            data,
            identity,
            a.stockItemId,
            c.stockItemId,
            edited.replacementStockItemId
          );
          replacementName = pair.source.name;
          productReplacements.push({
            lineLinkId: paired.id,
            sourceId: a.id,
            destId: c.id,
            sourceBeforeId: a.stockItemId,
            destBeforeId: c.stockItemId,
            sourceAfterId: pair.source.id,
            destAfterId: pair.destination.id,
            sourceBeforeName: a.itemName,
            destBeforeName: c.itemName,
            newName: replacementName,
          });
          changed = true;
        }
        const total = buildTotal(edited);
        const row = {
          sourceId: a.id,
          destId: c.id,
          quantity: String(edited.quantity),
          rate: cents(edited.rate).toFixed(2),
          lineTotal: total.toFixed(2),
          itemName: replacementName,
        };
        updates.push(row);
        goodsByPo.set(a.poId, (goodsByPo.get(a.poId) ?? new MoneyDecimal(0)).plus(total));
        if (
          !new MoneyDecimal(String(a.quantity)).eq(new MoneyDecimal(row.quantity)) ||
          cents(a.rate).toFixed(2) !== row.rate ||
          a.itemName !== row.itemName ||
          cents(a.lineTotal).toFixed(2) !== row.lineTotal
        )
          changed = true;
      }
      if (!changed) rejectEdit("No purchase-order values changed", "IC_EDIT_NO_CHANGE", 422);
      const poDeltas = data.source.map((g) => ({
        poId: g.po.id,
        goods: (goodsByPo.get(g.po.id) ?? new MoneyDecimal(0)).minus(cents(g.po.itemsTotal ?? "0")),
        charge: new MoneyDecimal(0),
      }));
      const next = fullPoCost(data.destination.po).plus(sumMoney(poDeltas.map((d) => d.goods)));
      if (!next.gt(0)) rejectEdit("A linked PO cannot have non-positive landed cost");
      const revision = await loadRevision(tx, data, input, identity, next, updates, replacementRequested, productReplacements, replacementFingerprint);
      const replacementsBySource = new Map(productReplacements.map((p) => [p.sourceId, p]));
      for (const line of updates) {
        const patch = { quantity: line.quantity, rate: line.rate, lineTotal: line.lineTotal, itemName: line.itemName };
        const replacement = replacementsBySource.get(line.sourceId);
        await tx
          .update(poLineItems)
          .set({ ...patch, ...(replacement ? { stockItemId: replacement.sourceAfterId } : {}) })
          .where(eq(poLineItems.id, line.sourceId));
        await tx
          .update(poLineItems)
          .set({ ...patch, ...(replacement ? { stockItemId: replacement.destAfterId } : {}) })
          .where(eq(poLineItems.id, line.destId));
      }
      const result = await applyCostDeltasTx(tx, data, {
        revisionId: revision.id,
        postingDate: input.postingDate,
        reason: input.reason,
        actorUserId: identity.actorUserId,
        poDeltas,
      });
      const releasedCredit = await releaseEditOverallocationTx(tx, {
        tradeId: data.trade.id,
        newLandedCost: result.amountAfter,
        actorUserId: identity.actorUserId,
        revisionId: revision.id,
      });
      const version = await completeRevisionTx(
        tx,
        data,
        revision.id,
        result.amountAfter,
        result.vouchers,
        identity,
        "line_edit",
        { changedLines: updates.length, releasedCredit, ...(replacementRequested ? { productReplacements } : {}) }
      );
      return {
        tradeId: input.tradeId,
        revisionId: revision.id,
        version,
        landedCost: result.amountAfter,
        replayed: false,
      };
    })
  );
}

async function loadRevision(
  tx: DbTransaction,
  data: TradeData,
  input: LinkedTradeEditInput,
  identity: EditIdentity,
  next: Decimal,
  updates: LinkedLineUpdate[],
  replacementRequested: boolean,
  productReplacements: LinkedProductReplacement[],
  replacementFingerprint: string | null
) {
  return await beginRevisionTx(tx, data, {
    expectedVersion: input.expectedVersion,
    requestKey: input.requestKey,
    kind: "line_edit",
    actorUserId: identity.actorUserId,
    initiatingCompanyId: identity.initiatingCompanyId,
    postingDate: input.postingDate,
    amountAfter: next.toFixed(2),
    reason: input.reason.trim(),
    evidence: { lines: updates, ...(replacementRequested ? { productReplacements, replacementFingerprint } : {}) },
  });
}

function buildTotal(edited: import("./tradeSyncLoadTradeTx").LinkedLineEdit) {
  return ((): Decimal => {
    try {
      return lineTotal(edited.quantity, edited.rate);
    } catch (e) {
      return rejectEdit(String(e), "IC_EDIT_INPUT", 422);
    }
  })();
}
