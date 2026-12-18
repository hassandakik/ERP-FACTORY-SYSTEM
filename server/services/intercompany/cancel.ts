/** Phase 5: cancel an unreceived trade without deleting POs, vouchers or real cash. */
import { hasRolePermission } from "@shared/accessControlV2RolePermissions";
import { and, eq, sql } from "drizzle-orm";
import { intercompanyAuditEvents, intercompanyTradeCancellations, intercompanyTrades } from "@shared/schema";
import { db, type DbTransaction } from "../../db";
import { postErpVoucherTx } from "../accounting/erp-voucher-posting/erpVoucherPosting";
import { rejectEdit, type EditIdentity, withTradeScope, isNettedIntercompanyTradeTx } from "./tradeSync";
import {
  loadCancellableTrade,
  validateHistoricalOrOrdinaryCancellation,
  cancellationFingerprint,
  type CancelIntercompanyTradeInput,
} from "./loadCancellableTrade";
export { cancellationFingerprint, type CancelIntercompanyTradeInput } from "./loadCancellableTrade";
import { lockAndReleaseCancelledTrade } from "./lockAndReleaseCancelledTrade";
import { defined } from "@shared/defined";

export async function cancelUnreceivedTrade(input: CancelIntercompanyTradeInput, actor: EditIdentity) {
  const cancellableTrade = await loadCancellableTrade(input, actor);
  const { fingerprint, trade } = cancellableTrade;
  return withTradeScope(actor, [trade.sourceCompanyId, trade.destinationCompanyId], () =>
    db.transaction((tx) => applyLinkedCancellationTx(tx, input, actor, { trade, fingerprint }, false))
  );
}

/** Cancel only the new unreceived internal resale, NOT the historical invoice
 * or migration clearing/supplier transfer. Caller must roll back the rehearsal. */
export async function rehearseHistoricalCancellationTx(
  tx: DbTransaction,
  input: CancelIntercompanyTradeInput,
  actor: EditIdentity,
  trade: Awaited<ReturnType<typeof loadCancellableTrade>>["trade"]
) {
  if (process.env.NODE_ENV !== "test" || !hasRolePermission(actor.actorRole, "system.developer"))
    throw new Error("Historical cancellation is restricted to disposable Developer rehearsals");
  validateHistoricalOrOrdinaryCancellation(input, actor);
  if (
    input.tradeId !== trade.id ||
    ![trade.sourceCompanyId, trade.destinationCompanyId].includes(actor.initiatingCompanyId)
  )
    throw new Error("Historical cancellation trade/actor mismatch");
  return applyLinkedCancellationTx(tx, input, actor, { trade, fingerprint: cancellationFingerprint(input) }, true);
}
async function applyLinkedCancellationTx(
  tx: DbTransaction,
  input: CancelIntercompanyTradeInput,
  actor: EditIdentity,
  { trade, fingerprint }: Pick<Awaited<ReturnType<typeof loadCancellableTrade>>, "trade" | "fingerprint">,
  historicalCancellationRehearsal: boolean
) {
  const lockAndReleaseCancelledTradeResult = await lockAndReleaseCancelledTrade(
    { trade, fingerprint },
    tx,
    input,
    actor,
    historicalCancellationRehearsal
  );
  if (lockAndReleaseCancelledTradeResult.done) return lockAndReleaseCancelledTradeResult.value;
  const { fresh, data, amount, totalReleased, accountingBasis, destinationBasisAccountId } =
    lockAndReleaseCancelledTradeResult;
  const money = amount.toFixed(2),
    reason = input.reason.trim();
  const netted = await isNettedIntercompanyTradeTx(tx, fresh.id);
  const sourceSale = await postErpVoucherTx(tx, {
    companyId: fresh.sourceCompanyId,
    voucherType: "Journal",
    voucherDate: input.postingDate,
    sourceModule: "INTERCOMPANY_CONTAINER",
    description: "Cancel at-cost intercompany sale, trade " + fresh.id,
    source: { type: "ic-phase5-cancel-sale", id: fresh.id },
    actor: { userId: actor.actorUserId, reason },
    lines: [
      {
        ledgerAccountId: defined(data.policy.sourceSalesAccountId, "policy sourceSalesAccountId"),
        debit: money,
        narration: "Reverse internal at-cost sale",
      },
      {
        ledgerAccountId: defined(data.policy.sourceReceivableAccountId, "policy sourceReceivableAccountId"),
        credit: money,
        narration: "Release Properties internal receivable",
      },
    ],
  });
  const sourceCost = await postErpVoucherTx(tx, {
    companyId: fresh.sourceCompanyId,
    voucherType: "Journal",
    voucherDate: input.postingDate,
    sourceModule: "INTERCOMPANY_CONTAINER",
    description: "Return original external goods to Properties purchases, trade " + fresh.id,
    source: { type: "ic-phase5-cancel-cost", id: fresh.id },
    actor: { userId: actor.actorUserId, reason },
    lines: [
      {
        ledgerAccountId: defined(data.policy.sourcePurchaseAccountId, "policy sourcePurchaseAccountId"),
        debit: money,
        narration: "Original external supplier purchase remains",
      },
      {
        ledgerAccountId: defined(data.policy.sourceCostAccountId, "policy sourceCostAccountId"),
        credit: money,
        narration: "Reverse unsold internal cost recognition",
      },
    ],
  });
  // Phase 5's immutable cancellation guard expects exactly two legs in
  // each original reversal voucher. Preserve that evidence and use a
  // distinct, idempotent technical journal to undo at-cost elimination.
  const nettingCancellation = netted
    ? await postErpVoucherTx(tx, {
        companyId: fresh.sourceCompanyId,
        voucherType: "Journal",
        voucherDate: input.postingDate,
        sourceModule: "INTERCOMPANY_CONTAINER",
        description: "Restore internal source classification after cancellation, trade " + fresh.id,
        source: { type: "ic-phase5-cancel-netting", id: fresh.id },
        actor: { userId: actor.actorUserId, reason },
        lines: [
          {
            ledgerAccountId: defined(data.policy.sourceCostAccountId, "policy sourceCostAccountId"),
            debit: money,
            narration: "Undo technical COGS elimination",
          },
          {
            ledgerAccountId: defined(data.policy.sourceSalesAccountId, "policy sourceSalesAccountId"),
            credit: money,
            narration: "Undo technical internal sales elimination",
          },
        ],
      })
    : null;
  const destination = await postErpVoucherTx(tx, {
    companyId: fresh.destinationCompanyId,
    voucherType: "Journal",
    voucherDate: input.postingDate,
    sourceModule: "INTERCOMPANY_CONTAINER",
    description: "Reverse unreceived intercompany accounting basis/supplier liability, trade " + fresh.id,
    source: { type: "ic-phase5-cancel-destination", id: fresh.id },
    actor: { userId: actor.actorUserId, reason },
    lines: [
      {
        supplierId: defined(data.policy.destinationSupplierId, "policy destinationSupplierId"),
        debit: money,
        narration: "Reverse payable to Hassan Properties",
      },
      buildLedgerAccountIdFields(destinationBasisAccountId, money, accountingBasis),
    ],
  });
  if (sourceSale.replayed || sourceCost.replayed || nettingCancellation?.replayed || destination.replayed)
    rejectEdit("Cancellation journals exist without matching cancellation evidence", "IC_CANCEL_REPLAY");
  const [cancellation] = await tx
    .insert(intercompanyTradeCancellations)
    .values({
      tradeId: fresh.id,
      relationshipId: fresh.relationshipId,
      sourceCompanyId: fresh.sourceCompanyId,
      destinationCompanyId: fresh.destinationCompanyId,
      requestKey: input.requestKey,
      requestFingerprint: fingerprint,
      expectedVersion: fresh.version,
      postingDate: input.postingDate,
      landedCost: money,
      sourceSaleReversalVoucherId: sourceSale.voucher.id,
      sourceCostReversalVoucherId: sourceCost.voucher.id,
      destinationGitReversalVoucherId: destination.voucher.id,
      reason,
      cancellationEvidence: input.cancellationEvidence.trim(),
      releasedCredit: totalReleased.toFixed(2),
      actorUserId: actor.actorUserId,
    })
    .returning();

  await markTradeCancelled(tx, fresh);
  await tx.execute(sql.raw("SELECT set_config('erp.ic_phase5_cancel','',true)"));
  await tx.insert(intercompanyAuditEvents).values({
    eventKey: "ic-phase5-cancellation:" + cancellation.id,
    relationshipId: fresh.relationshipId,
    sourceCompanyId: fresh.sourceCompanyId,
    actorUserId: actor.actorUserId,
    eventType: "intercompany-unreceived-trade-canceled",
    sourceReference: "trade:" + fresh.id,
    payload: {
      cancellationId: cancellation.id,
      originalExternalSupplierPosPreserved: data.source.map((s) => s.po.id),
      physicalContainerId: fresh.physicalContainerId,
      noCashVoucherPosted: true,
      sharedChargeDecision: input.sharedChargeDecision,
      releasedOriginalPairCredit: totalReleased.toFixed(2),
      sourceSaleVoucherId: sourceSale.voucher.id,
      sourceCostVoucherId: sourceCost.voucher.id,
      technicalNettingCancellationVoucherId: nettingCancellation?.voucher.id ?? null,
      destinationVoucherId: destination.voucher.id,
      accountingBasis,
      destinationBasisAccountId,
      historicalExternalLiabilityPreserved: data.originKind === "historical-po",
      evidence: input.cancellationEvidence.trim(),
    },
  });
  return {
    tradeId: fresh.id,
    canceled: true,
    replayed: false,
    cancellationId: cancellation.id,
    releasedCredit: totalReleased.toFixed(2),
  };
}

function buildLedgerAccountIdFields(
  destinationBasisAccountId: number,
  money: string,
  accountingBasis: "git" | "historical-periodic"
) {
  return {
    ledgerAccountId: destinationBasisAccountId,
    credit: money,
    narration:
      accountingBasis === "git"
        ? "Reverse unreceived goods in transit"
        : "Reverse unreceived periodic resale purchases",
  };
}

async function markTradeCancelled(tx: DbTransaction, fresh: { id: number; version: number }) {
  const [updated] = await tx
    .update(intercompanyTrades)
    .set({
      state: "canceled",
      canceledAt: new Date(),
      version: fresh.version + 1,
    })
    .where(and(eq(intercompanyTrades.id, fresh.id), eq(intercompanyTrades.version, fresh.version)))
    .returning();
  if (!updated) rejectEdit("A simultaneous trade update invalidated the cancellation");
}

// The sales-transfer service already holds the verified membership and order locks.
// Keep this transaction open until source stock and the original purchase are restored.
export async function cancelTransferTradeTx(
  tx: DbTransaction,
  input: CancelIntercompanyTradeInput,
  actor: EditIdentity,
) {
  validateHistoricalOrOrdinaryCancellation(input, actor);
  const [trade] = await tx.select().from(intercompanyTrades).where(eq(intercompanyTrades.id, input.tradeId));
  if (!trade || trade.sourceCompanyId !== actor.initiatingCompanyId)
    rejectEdit("Transfer trade belongs to another company");
  return applyLinkedCancellationTx(tx, input, actor, { trade, fingerprint: cancellationFingerprint(input) }, false);
}
