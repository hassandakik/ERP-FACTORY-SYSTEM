// Extracted from ./immutableStockTransferRevisionLifecycle.ts to keep that module under the source-size cap.
import { type AuditTxHook } from "../../lib/auditTxHook";
import { and, eq, inArray, sql } from "drizzle-orm";
import type Decimal from "decimal.js";
import { stockChargeState, writeChargeLifecycleState } from "../inventory/stockTransferChargeLifecycleState";
import { db } from "../../db";
import { assertNoBaleMirrorMovementTx } from "../accounting/perpetualInventory/cutoverRefusal";
import { applyTransferRevisionDeltaTx, postTransferResidualTx } from "../inventory/conservedStockTransfer";
import { journalStockTransferLeg, nextStockTransferRevision } from "../inventory/stockTransferJournal";
import { lineValueMoved, reversalDate } from "../inventory/value-exact-reversal/valueExactReversal";
import { stockTransferItems, stockTransferRevisions, stockTransferVouchers, vouchers } from "@shared/schema";
import type { LifecycleError } from "../immutableStockTransferRevisionInput";
import { firstRow, lifecycleError, positiveInteger } from "./immutableStockTransferRevisionQueries";
import { lineAmount, MoneyDecimal, toMoney } from "../../lib/money";
import {
  toRevisionAuditItems,
  type ReviewImmutableRevisionResult,
} from "./immutableStockTransferRevisionLifecycleAssertCompanyScope";
import { prepareStockTransferRevisionApproval } from "./prepareStockTransferRevisionApproval";

export async function approveImmutableStockTransferRevision(
  companyIdInput: number,
  revisionIdInput: number,
  reviewerIdInput: string,
  auditTx?: AuditTxHook<ReviewImmutableRevisionResult>,
  existingTx?: Parameters<Parameters<typeof db.transaction>[0]>[0]
): Promise<ReviewImmutableRevisionResult> {
  const companyId = positiveInteger(companyIdInput, "Company ID");
  const revisionId = positiveInteger(revisionIdInput, "Revision ID");
  const reviewerId = String(reviewerIdInput || "").trim();
  if (!reviewerId) throw new Error("Reviewer ID is required");

  const executeApproval = async (tx: Parameters<Parameters<typeof db.transaction>[0]>[0]) => {
    const stockTransferRevisionApproval = await prepareStockTransferRevisionApproval(
      tx,
      auditTx,
      revisionId,
      companyId
    );
    if (stockTransferRevisionApproval.done) return stockTransferRevisionApproval.value;
    const {
      finish,
      transferId,
      voucherId,
      revisionNumber,
      inventoryApplied,
      destinationLocationId,
      pendingIds,
      revisionItems,
      overriddenRevisionIds,
      changes,
    } = stockTransferRevisionApproval;

    await checkRevisionStock(tx, companyId, stockTransferRevisionApproval);

    const canonicalRevision = await nextStockTransferRevision(tx, companyId, transferId);
    if (inventoryApplied) {
      // Wave 11: a factory bale-mirror item is moved in the factory after the cut-over.
      await assertNoBaleMirrorMovementTx(
        tx,
        companyId,
        changes.filter((change) => Math.abs(change.delta) >= 0.0005).map((change) => change.stockItemId),
        "stock-transfer-revision"
      );
    }
    // Wave 15: the revision moves value conserved and each line keeps its
    // value_moved (see applyTransferRevisionDeltaTx).
    const draft = await beginDraftRevision(tx, transferId, voucherId, companyId);
    const deltas: Decimal[] = [];
    for (const change of changes) {
      let valueMoved: string | null | undefined = change.existing?.valueMoved;
      if (inventoryApplied && Math.abs(change.delta) >= 0.0005) {
        const buildApplyTransferRevisionDeltaTxInput = (): Parameters<typeof applyTransferRevisionDeltaTx>[1] => ({
          companyId,
          sourceLocationId: change.sourceLocationId,
          destinationLocationId,
          stockItemId: change.stockItemId,
          oldQuantity: change.existing?.quantity ?? 0,
          newQuantity: change.newQuantity.toFixed(3),
          lineValue: change.existing
            ? lineValueMoved({ valueMoved: change.existing.valueMoved, total: change.existing.totalAmount })
            : 0,
          fallbackRate: change.rate,
          sourceVoucherType: "Stock Transfer",
          sourceVoucherId: voucherId,
        });
        const applied = await applyTransferRevisionDeltaTx(tx, buildApplyTransferRevisionDeltaTxInput());
        deltas.push(...applied.deltas);
        valueMoved = applied.valueMoved.toFixed(2);
      }

      await saveRevisionLine(tx, transferId, change, valueMoved);
      if (inventoryApplied && Math.abs(change.delta) >= 0.0005) {
        // A revision applies a delta, not a whole quantity: positive moves more
        // stock out to the destination, negative brings some of it back. The
        // journal records the direction the stock actually travelled, so the
        // legs are swapped for a negative delta rather than logged as a
        // negative issue nobody would read correctly.
        const buildJournalStockTransferLegInput = (): Parameters<typeof journalStockTransferLeg>[1] => ({
          companyId,
          transferId,
          revision: canonicalRevision,
          phase: change.delta > 0 ? "issue" : "reverse",
          fromLocationId: change.delta > 0 ? change.sourceLocationId : destinationLocationId,
          toLocationId: change.delta > 0 ? destinationLocationId : change.sourceLocationId,
          leg: { stockItemId: change.stockItemId, quantity: change.delta, rate: change.rate },
        });
        await journalStockTransferLeg(tx, buildJournalStockTransferLegInput());
      }
    }

    await postTransferResidualTx(tx, {
      companyId,
      transferId,
      date: await reversalDate(tx, companyId),
      reference: `Transfer ${transferId}`,
      deltas,
    });

    const finalItems = await tx.select().from(stockTransferItems).where(eq(stockTransferItems.transferId, transferId));
    const totalAmount = finalItems
      .reduce((sum, item) => sum.plus(lineAmount(item.quantity, item.rate)), new MoneyDecimal(0))
      .toFixed(2);
    const uniqueSources = Array.from(
      new Set(finalItems.map((item) => item.sourceLocationId).filter((value): value is number => Boolean(value)))
    );
    const headerSourceId = uniqueSources.length === 1 ? uniqueSources[0] : null;

    await tx
      .update(stockTransferVouchers)
      .set({ sourceLocationId: headerSourceId })
      .where(eq(stockTransferVouchers.id, transferId));
    await tx
      .update(vouchers)
      .set({ totalAmount, locationId: headerSourceId, ...(headerSourceId === null ? { locationName: null } : {}) })
      .where(eq(vouchers.id, voucherId));
    if (draft) {
      if (!finalItems.length) {
        throw lifecycleError("A charged draft needs at least one item.", "STOCK_TRANSFER_REVISION_STATUS");
      }
      await writeChargeLifecycleState(
        tx,
        { companyId, transferId, userId: reviewerId, action: "approve-draft-revisions" },
        { ...draft, revision: draft.revision + 1 }
      );
    }
    await tx.execute(sql`
      UPDATE stock_transfer_revisions
      SET status = 'approved', optional = false, reviewed_at = now(), reviewed_by = ${reviewerId}
      WHERE id = ${revisionId} AND status = 'pending'
    `);
    // Every other pending revision whose items landed in the merge is approved
    // alongside it — their quantities are now part of the transfer.
    const coApprovedIds = pendingIds.filter((id) => id !== revisionId && !overriddenRevisionIds.includes(id));
    if (coApprovedIds.length > 0) {
      await tx
        .update(stockTransferRevisions)
        .set({ status: "approved", optional: false, reviewedAt: new Date(), reviewedBy: reviewerId })
        .where(and(inArray(stockTransferRevisions.id, coApprovedIds), eq(stockTransferRevisions.status, "pending")));
    }
    // Anything still pending contributed nothing to the merge (every key it
    // touched was overridden by a newer revision), or arrived after the lock.
    await tx.execute(sql`
      UPDATE stock_transfer_revisions
      SET
        status = 'superseded',
        optional = false,
        reviewed_at = now(),
        reviewed_by = ${reviewerId},
        superseded_by_revision_id = ${revisionId}
      WHERE transfer_id = ${transferId}
        AND id <> ${revisionId}
        AND status = 'pending'
    `);

    const auditRates = new Map(
      changes.map((change) => [`${change.stockItemId}:${change.sourceLocationId}`, change.rate] as const)
    );
    return finish({
      revisionId,
      transferId,
      voucherId,
      revisionNumber,
      transition: "approved",
      changedItemCount: changes.filter((change) => Math.abs(change.delta) >= 0.0005).length,
      appliedRevisionCount: pendingIds.length - overriddenRevisionIds.length,
      inventoryApplied,
      totalAmount,
      items: toRevisionAuditItems(revisionItems, auditRates),
    });
  };
  // Batch callers share one parent transaction so either every transfer is
  // approved or none of their inventory, voucher, or audit changes commit.
  return existingTx ? executeApproval(existingTx) : db.transaction(executeApproval);
}

type Approval = Extract<Awaited<ReturnType<typeof prepareStockTransferRevisionApproval>>, { done: false }>;
type Transaction = Parameters<typeof prepareStockTransferRevisionApproval>[0];
async function checkRevisionStock(
  tx: Transaction,
  companyId: number,
  { inventoryApplied, changes, destinationLocationId }: Approval
) {
  if (!inventoryApplied) return;
  for (const change of changes) {
    if (change.delta > 0) {
      const sourceInventory = firstRow(
        await tx.execute(sql`
              SELECT quantity
              FROM inventory
              WHERE company_id = ${companyId}
                AND location_id = ${change.sourceLocationId}
                AND stock_item_id = ${change.stockItemId}
              FOR UPDATE
            `)
      );
      const available = Number(sourceInventory?.quantity ?? 0);
      assertSourceStock(change, available);
    } else if (change.delta < 0) {
      const destinationInventory = firstRow(
        await tx.execute(sql`
              SELECT quantity
              FROM inventory
              WHERE company_id = ${companyId}
                AND location_id = ${destinationLocationId}
                AND stock_item_id = ${change.stockItemId}
              FOR UPDATE
            `)
      );
      const required = Math.abs(change.delta);
      const available = Number(destinationInventory?.quantity ?? 0);
      assertDestinationStock(change, required, available);
    }
  }
}
async function saveRevisionLine(
  tx: Transaction,
  transferId: number,
  change: Approval["changes"][number],
  valueMoved: string | null | undefined
) {
  if (change.existing) {
    if (change.newQuantity <= 0) {
      await tx.delete(stockTransferItems).where(eq(stockTransferItems.id, change.existing.id));
    } else {
      await tx
        .update(stockTransferItems)
        .set({
          quantity: toMoney(change.newQuantity).toFixed(3),
          totalAmount: lineAmount(change.newQuantity, change.rate).toFixed(2),
          valueMoved: valueMoved ?? null,
        })
        .where(eq(stockTransferItems.id, change.existing.id));
    }
  } else if (change.newQuantity > 0) {
    await tx.insert(stockTransferItems).values({
      transferId,
      stockItemId: change.stockItemId,
      sourceLocationId: change.sourceLocationId,
      quantity: toMoney(change.newQuantity).toFixed(3),
      rate: toMoney(change.rate).toFixed(2),
      totalAmount: lineAmount(change.newQuantity, change.rate).toFixed(2),
      valueMoved: valueMoved ?? null,
    });
  }
}

function assertSourceStock(change: Approval["changes"][number], available: number) {
  if (available + 1e-9 < change.delta) {
    const error: LifecycleError = lifecycleError(
      `Insufficient stock for revision item ${change.stockItemId}: required ${change.delta}, available ${available}`,
      "STOCK_TRANSFER_INSUFFICIENT_STOCK"
    );
    error.stockItemId = change.stockItemId;
    error.sourceLocationId = change.sourceLocationId;
    error.requiredQuantity = change.delta;
    error.availableQuantity = available;
    throw error;
  }
}
function assertDestinationStock(change: Approval["changes"][number], required: number, available: number) {
  if (available + 1e-9 < required) {
    const error: LifecycleError = lifecycleError(
      `Destination stock is too low to reduce transfer item ${change.stockItemId}: required ${required}, available ${available}`,
      "STOCK_TRANSFER_DESTINATION_STOCK_CONFLICT"
    );
    error.stockItemId = change.stockItemId;
    error.requiredQuantity = required;
    error.availableQuantity = available;
    throw error;
  }
}

// lockedRevision already holds both rows until commit. Use the same transient
// state as finalizeChargedDraft, but restore the draft before recording approval.
export async function beginDraftRevision(tx: Transaction, transferId: number, voucherId: number, companyId: number) {
  const [order] = await tx
    .select({
      state: stockTransferVouchers.chargeLifecycle,
      journal: stockTransferVouchers.chargeVoucherId,
      posting: stockTransferVouchers.chargePosting,
      applied: stockTransferVouchers.inventoryApplied,
      optional: vouchers.optional,
    })
    .from(stockTransferVouchers)
    .innerJoin(vouchers, and(eq(vouchers.id, stockTransferVouchers.voucherId), eq(vouchers.companyId, companyId)))
    .where(and(eq(stockTransferVouchers.id, transferId), eq(vouchers.id, voucherId)));
  if (!order) throw new Error("Stock transfer not found");
  if (order.state == null && order.journal == null && order.posting == null) return null;
  const draft = stockChargeState(order.state);
  if (
    draft?.status !== "draft" ||
    !draft.charges.length ||
    draft.lastJournalId != null ||
    order.journal != null ||
    order.posting != null ||
    order.optional !== true ||
    order.applied !== false
  ) {
    throw lifecycleError(
      "Only unposted optional orders with draft charges can be revised.",
      "STOCK_TRANSFER_REVISION_STATUS"
    );
  }
  await tx
    .update(stockTransferVouchers)
    .set({ chargeLifecycle: { ...draft, status: "finalizing" } })
    .where(eq(stockTransferVouchers.id, transferId));
  return draft;
}
