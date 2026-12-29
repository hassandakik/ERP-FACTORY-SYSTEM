import { eq, sql } from "drizzle-orm";
import { intercompanyImportBatchContainers, intercompanyTradeRevisions, inventoryValueMovements } from "@shared/schema";
import { db, type DbTransaction } from "../../db";
import { lockCompany } from "../../lib/companyLocks";
import { sumMoney, toMoney } from "../../lib/money";
import { defined } from "@shared/defined";
import { adjustInventory } from "../../inventoryHelper";
import { postStockMovementTx } from "../inventory/stockMovementIntegrityService";
import { createDatabaseStockMovementAdapter } from "../inventory/databaseStockMovementAdapter";
import { postErpVoucherTx } from "../accounting/erp-voucher-posting/erpVoucherPosting";
import { ledgerAccountByCodeTx } from "../accounting/perpetualInventory/linkedJournal";
import { auditDigest } from "./cutoverAuditJson";
import { beginRevisionTx, completeRevisionTx } from "./completeRevisionTx";
import { assertTradeAccess } from "./tradeSyncHelpers";
import {
  loadTradeTx,
  rejectEdit,
  validateRequestKey,
  postingDay,
  withTradeScope,
  type EditIdentity,
  type TradeData,
} from "./tradeSyncLoadTradeTx";
import { cents, signedPair } from "./payment-core/tradeRevisionMath";
import { releaseEditOverallocationTx } from "./payment-core/paymentAllocationCore";
import { planPartialReturn, type PartialReturnInput } from "./linkedReceiptPartialReturnPlan";

export async function returnLinkedReceiptPart(input: PartialReturnInput, actor: EditIdentity) {
  const trade = await assertTradeAccess(input.tradeId, actor);
  if (actor.initiatingCompanyId !== trade.destinationCompanyId)
    rejectEdit("Return must be posted by the receiving company", "IC_PARTIAL_RETURN_SCOPE", 403);
  validateRequestKey(input.requestKey);
  postingDay(input.postingDate);
  return withTradeScope(actor, [trade.sourceCompanyId, trade.destinationCompanyId], () =>
    db.transaction(async (tx) => {
      await lockCompany(tx, "linkedTrade", trade.sourceCompanyId);
      const [duplicate] = await tx
        .select()
        .from(intercompanyTradeRevisions)
        .where(eq(intercompanyTradeRevisions.requestKey, input.requestKey));
      if (duplicate) {
        if (
          duplicate.tradeId !== trade.id ||
          duplicate.kind !== "partial_return" ||
          duplicate.state !== "completed" ||
          (duplicate.evidence as { fingerprint?: string }).fingerprint !== auditDigest(input)
        )
          rejectEdit("Return request key was used for another correction", "IC_PARTIAL_RETURN_REPLAY");
        return {
          tradeId: trade.id,
          revisionId: duplicate.id,
          version: duplicate.revisionNumber,
          landedCost: duplicate.amountAfter,
          voucherIds: duplicate.postedVoucherIds,
          replayed: true,
        };
      }
      for (const company of [trade.sourceCompanyId, trade.destinationCompanyId].sort((a, b) => a - b)) {
        await lockCompany(tx, "closedPeriod", company);
        await tx.execute(sql`SELECT public.erp_assert_accounting_date_open(${company},${input.postingDate}::date)`);
      }
      return applyReturn(tx, await loadTradeTx(tx, trade.id), input, actor);
    })
  );
}

type Plan = Awaited<ReturnType<typeof planPartialReturn>>;
async function returnStock(
  tx: DbTransaction,
  plan: Plan,
  revisionId: number,
  input: PartialReturnInput,
  actor: EditIdentity
) {
  const { receipt } = plan;
  const outcome = [];
  for (const row of plan.rows) {
    const quantity = toMoney(row.quantity);
    const moved = await adjustInventory(
      tx,
      receipt.locationId,
      row.stockItemId,
      -quantity.toNumber(),
      receipt.destinationCompanyId,
      undefined,
      "Linked Partial Return",
      revisionId
    );
    const relief = cents(moved.valueDelta).negated();
    if (
      !toMoney(moved.previousQuantity).minus(moved.newQuantity).eq(quantity) ||
      toMoney(moved.newQuantity).lt(0) ||
      relief.lt(0) ||
      !cents(moved.previousTotalValue).minus(cents(moved.newTotalValue)).eq(relief)
    )
      rejectEdit("Returned stock did not reconcile", "IC_PARTIAL_RETURN_STOCK");
    const movement = await postStockMovementTx(
      tx,
      {
        companyId: receipt.destinationCompanyId,
        stockItemId: row.stockItemId,
        kind: "issue",
        fromLocationId: receipt.locationId,
        quantity: row.quantity,
        unitCost: relief.div(quantity).toFixed(7),
        occurredAt: input.postingDate + "T12:00:00Z",
        allowNegativeStock: true,
        source: {
          sourceType: "linked-receipt-partial-return",
          sourceId: String(revisionId),
          idempotencyKey: `ic-partial-return:${revisionId}:${row.stockItemId}`,
        },
        actor: { userId: actor.actorUserId, reason: input.reason },
      },
      createDatabaseStockMovementAdapter()
    );
    if (movement.idempotent || movement.movements.length !== 1 || !cents(movement.value).eq(relief))
      rejectEdit("Return movement did not reconcile", "IC_PARTIAL_RETURN_STOCK");
    await tx.insert(inventoryValueMovements).values({
      companyId: receipt.destinationCompanyId,
      locationId: receipt.locationId,
      stockItemId: row.stockItemId,
      sourceType: "linked-receipt-partial-return",
      sourceId: String(revisionId),
      sourceNumber: `IC-RETURN-${revisionId}`,
      movementDate: input.postingDate,
      quantityDelta: quantity.negated().toFixed(3),
      valueDelta: relief.negated().toFixed(2),
    });
    outcome.push({
      ...row,
      inventoryRelief: relief.toFixed(2),
      movementId: movement.movements[0].id,
      afterQuantity: toMoney(moved.newQuantity).toFixed(3),
      afterValue: cents(moved.newTotalValue).toFixed(2),
    });
  }
  return outcome;
}

async function returnJournals(
  tx: DbTransaction,
  data: TradeData,
  args: {
    plan: Plan;
    revisionId: number;
    relief: ReturnType<typeof cents>;
    input: PartialReturnInput;
    actor: EditIdentity;
  }
) {
  const { plan, revisionId, relief, input, actor } = args;
  const { trade, policy } = data;
  const narration =
    "Linked partial return: " + data.physical.containerNumber + " / " + input.partialReturn.documentReference;
  // Under netted at-cost accounting, the source reverses the external payable against the destination receivable.
  const source = await postErpVoucherTx(tx, {
    companyId: trade.sourceCompanyId,
    voucherType: "Journal",
    voucherDate: input.postingDate,
    currency: "USD",
    sourceModule: "INTERCOMPANY_CONTAINER",
    description: narration,
    source: { type: "ic-partial-return-source", id: revisionId },
    actor: { userId: actor.actorUserId, reason: input.reason },
    lines: signedPair(
      { supplierId: defined(plan.source.supplierId, "supplier") },
      { ledgerAccountId: defined(policy.sourceReceivableAccountId, "receivable") },
      plan.totalCredit,
      narration
    ),
  });
  const variance = await ledgerAccountByCodeTx(
    tx,
    trade.destinationCompanyId,
    "SUPPLIER_RETURN_COST_VARIANCE",
    "Supplier Return Landed-Cost Variance",
    "Indirect Expense"
  );
  const inventoryAccount = defined(plan.receipt.inventoryAccountId, "receipt inventory account");
  const destination = await postErpVoucherTx(tx, {
    companyId: trade.destinationCompanyId,
    voucherType: "Journal",
    voucherDate: input.postingDate,
    currency: "USD",
    sourceModule: "INTERCOMPANY_CONTAINER",
    description: narration,
    source: { type: "ic-partial-return-destination", id: revisionId },
    actor: { userId: actor.actorUserId, reason: input.reason },
    lines: [
      {
        supplierId: defined(policy.destinationSupplierId, "destination supplier"),
        debit: plan.totalCredit.toFixed(2),
        narration,
      },
      { ledgerAccountId: inventoryAccount, credit: relief.toFixed(2), narration },
      ...(!relief.eq(plan.totalCredit)
        ? [
            {
              ledgerAccountId: variance,
              ...(relief.gt(plan.totalCredit)
                ? { debit: relief.minus(plan.totalCredit).toFixed(2) }
                : { credit: plan.totalCredit.minus(relief).toFixed(2) }),
              narration,
            },
          ]
        : []),
    ],
  });
  if (source.replayed || destination.replayed)
    rejectEdit("Return journal exists without a completed return", "IC_PARTIAL_RETURN_REPLAY");
  return [source.voucher.id, destination.voucher.id];
}

async function applyReturn(tx: DbTransaction, data: TradeData, input: PartialReturnInput, actor: EditIdentity) {
  const plan = await planPartialReturn(tx, data, input, actor);
  const partialReturn = {
    receiptId: plan.receipt.id,
    documentReference: input.partialReturn.documentReference,
    goodsCredit: plan.goodsCredit.toFixed(2),
    documentCredit: plan.documentCredit.toFixed(2),
    documentCharges: plan.newDocumentCharges.toFixed(2),
    totalCredit: plan.totalCredit.toFixed(2),
    rows: plan.rows,
  };
  const revision = await beginRevisionTx(tx, data, {
    expectedVersion: input.expectedVersion,
    requestKey: input.requestKey,
    kind: "partial_return",
    actorUserId: actor.actorUserId,
    initiatingCompanyId: actor.initiatingCompanyId,
    postingDate: input.postingDate,
    amountAfter: plan.remaining.toFixed(2),
    reason: input.reason,
    evidence: { partialReturn, fingerprint: auditDigest(input) },
  });
  const rows = await returnStock(tx, plan, revision.id, input, actor);
  const relief = sumMoney(rows.map((row) => row.inventoryRelief));
  const voucherIds = await returnJournals(tx, data, { plan, revisionId: revision.id, relief, input, actor });
  const landedCost = plan.remaining.toFixed(2);
  await tx
    .update(intercompanyImportBatchContainers)
    .set({ confirmedLandedCost: landedCost })
    .where(eq(intercompanyImportBatchContainers.id, data.imported.id));
  const releasedCredit = await releaseEditOverallocationTx(tx, {
    tradeId: data.trade.id,
    newLandedCost: landedCost,
    actorUserId: actor.actorUserId,
    revisionId: revision.id,
  });
  const version = await completeRevisionTx(tx, data, revision.id, landedCost, voucherIds, actor, "partial_return", {
    partialReturn: { ...partialReturn, rows, inventoryRelief: relief.toFixed(2) },
    releasedCredit,
  });
  return { tradeId: data.trade.id, revisionId: revision.id, version, landedCost, voucherIds, replayed: false };
}
