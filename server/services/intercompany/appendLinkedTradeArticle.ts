import { eq } from "drizzle-orm";
import { containerCharges, intercompanyTradeLineLinks, intercompanyTradeRevisions, poLineItems } from "@shared/schema";
import { db, type DbTransaction } from "../../db";
import { lockCompany } from "../../lib/companyLocks";
import { defined } from "@shared/defined";
import { auditDigest } from "./cutoverAuditJson";
import { exactNonnegativeRate, exactPositiveQuantity, fullPoCost, lineTotal } from "./payment-core/tradeRevisionMath";
import { releaseEditOverallocationTx } from "./payment-core/paymentAllocationCore";
import { applyCostDeltasTx } from "./tradeSyncApplyCostDeltasTx";
import { beginRevisionTx, completeRevisionTx } from "./completeRevisionTx";
import { assertTradeAccess } from "./tradeSyncHelpers";
import { assertAdditionScope, prepareDocumentCharge, resolveAdditionPair } from "./linkedArticleAdditionPlan";
import {
  loadTradeTx,
  rejectEdit,
  validateRequestKey,
  withTradeScope,
  type EditIdentity,
  type LinkedTradeEditInput,
  type TradeData,
} from "./tradeSyncLoadTradeTx";

export type LinkedArticleAdditionInput = LinkedTradeEditInput & {
  addition: {
    stockItemId: number;
    quantity: string;
    rate: string;
    documentCharges: string;
    documentReference: string;
    confirmedSupplierCorrection: true;
  };
};

async function writeDocumentCharge(
  tx: DbTransaction,
  data: TradeData,
  charge: Awaited<ReturnType<typeof prepareDocumentCharge>>
) {
  if (charge.delta.isZero()) return;
  if (charge.existing !== null)
    await tx
      .update(containerCharges)
      .set({ amount: charge.next.toFixed(2) })
      .where(eq(containerCharges.id, charge.existing));
  else
    await tx
      .insert(containerCharges)
      .values({ containerId: data.physical.id, chargeType: "Document Charges", amount: charge.next.toFixed(2) });
}

async function postArticleAddition(
  tx: DbTransaction,
  data: TradeData,
  input: LinkedArticleAdditionInput,
  actor: EditIdentity
) {
  const { sourcePo, amount, addition, goods, charge } = await planAddition(tx, data, input, actor);
  const revision = await beginRevisionTx(tx, data, {
    expectedVersion: input.expectedVersion,
    requestKey: input.requestKey,
    kind: "line_edit",
    actorUserId: actor.actorUserId,
    initiatingCompanyId: actor.initiatingCompanyId,
    postingDate: input.postingDate,
    amountAfter: amount.toFixed(2),
    reason: input.reason.trim(),
    evidence: { articleAddition: addition, additionFingerprint: auditDigest(input) },
  });
  await insertArticlePair(tx, data.trade.id, revision.id, addition);
  await writeDocumentCharge(tx, data, charge);
  const result = await applyCostDeltasTx(tx, data, {
    revisionId: revision.id,
    postingDate: input.postingDate,
    reason: input.reason,
    actorUserId: actor.actorUserId,
    chargeEvidenceReference: addition.documentReference,
    poDeltas: [{ poId: sourcePo.id, goods, charge: charge.delta, chargeField: "documentCharges" }],
  });
  const releasedCredit = await releaseEditOverallocationTx(tx, {
    tradeId: data.trade.id,
    newLandedCost: result.amountAfter,
    actorUserId: actor.actorUserId,
    revisionId: revision.id,
  });
  const version = await completeRevisionTx(
    tx,
    data,
    revision.id,
    result.amountAfter,
    result.vouchers,
    actor,
    "line_edit",
    { articleAddition: addition, releasedCredit }
  );
  return { tradeId: data.trade.id, revisionId: revision.id, version, landedCost: result.amountAfter, replayed: false };
}

export async function appendLinkedTradeArticle(input: LinkedArticleAdditionInput, actor: EditIdentity) {
  const trade = await assertTradeAccess(input.tradeId, actor);
  validateRequestKey(input.requestKey);
  return withTradeScope(actor, [trade.sourceCompanyId, trade.destinationCompanyId], () =>
    db.transaction(async (tx) => {
      await lockCompany(tx, "linkedTrade", trade.sourceCompanyId);
      const [duplicate] = await tx
        .select()
        .from(intercompanyTradeRevisions)
        .where(eq(intercompanyTradeRevisions.requestKey, input.requestKey));
      if (duplicate) {
        assertReplayMatches(duplicate, input);
        return {
          tradeId: trade.id,
          revisionId: duplicate.id,
          version: duplicate.revisionNumber,
          landedCost: duplicate.amountAfter,
          replayed: true,
        };
      }
      return postArticleAddition(tx, await loadTradeTx(tx, trade.id), input, actor);
    })
  );
}

async function planAddition(
  tx: DbTransaction,
  data: TradeData,
  input: LinkedArticleAdditionInput,
  actor: EditIdentity
) {
  assertAdditionScope(data, input);
  const pair = await resolveAdditionPair(tx, data, actor, input.addition.stockItemId);
  const charge = await prepareDocumentCharge(tx, data, input.addition.documentCharges);
  const goods = lineTotal(input.addition.quantity, input.addition.rate);
  if (!goods.gt(0)) rejectEdit("The added article needs a positive cost.", "IC_ADD_AMOUNT");
  const sourcePo = defined(data.source[0], "original source PO").po;
  const amount = fullPoCost(data.destination.po).plus(goods).plus(charge.delta);
  const addition = {
    ...pair,
    sourcePoId: sourcePo.id,
    destinationPoId: data.destination.po.id,
    quantity: exactPositiveQuantity(input.addition.quantity).toFixed(3),
    rate: exactNonnegativeRate(input.addition.rate).toFixed(2),
    lineTotal: goods.toFixed(2),
    documentReference: input.addition.documentReference.trim(),
    documentCharges: charge.next.toFixed(2),
  };
  return { sourcePo, amount, addition, goods, charge };
}
async function insertArticlePair(
  tx: DbTransaction,
  tradeId: number,
  revisionId: number,
  addition: Awaited<ReturnType<typeof planAddition>>["addition"]
) {
  const { quantity, rate, itemName, lineTotal: total } = addition;
  const [sourceLine] = await tx
    .insert(poLineItems)
    .values({ poId: addition.sourcePoId, stockItemId: addition.sourceId, quantity, rate, itemName, lineTotal: total })
    .returning();
  const [destLine] = await tx
    .insert(poLineItems)
    .values({
      poId: addition.destinationPoId,
      stockItemId: addition.destinationId,
      quantity,
      rate,
      itemName,
      lineTotal: total,
    })
    .returning();
  await tx.insert(intercompanyTradeLineLinks).values({
    tradeId: tradeId,
    sourceLineId: sourceLine.id,
    destinationLineId: destLine.id,
    addedRevisionId: revisionId,
  });
}

function assertReplayMatches(
  duplicate: typeof intercompanyTradeRevisions.$inferSelect,
  input: LinkedArticleAdditionInput
) {
  if (
    duplicate.tradeId !== input.tradeId ||
    duplicate.kind !== "line_edit" ||
    duplicate.state !== "completed" ||
    (duplicate.evidence as { additionFingerprint?: string }).additionFingerprint !== auditDigest(input)
  )
    rejectEdit("Request key was used for another linked correction.", "IC_EDIT_REPLAY");
}
