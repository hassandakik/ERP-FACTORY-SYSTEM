import type { Request } from "express";
import type { AuditTxHook } from "../../lib/auditTxHook";
import type {
  ImmutableRevisionItemInput,
  ImmutableRevisionResult,
  ReviewImmutableRevisionResult,
} from "../../services/immutable-stock-transfer-revision-lifecycle/immutableStockTransferRevisionLifecycle";
import {
  captureStockTransferRevisionReviewTx,
  captureStockTransferRevisionTx,
} from "../../services/inventory/stockTransferWorkflowCapture";
import { auditRevision, revisionItemsForAudit } from "./immutableStockTransferRevisionRoutesHelpers";

interface SubmittedRevision {
  note?: string | null;
  pending: boolean;
  sourceLocationIdLimit: number | null;
  items: ImmutableRevisionItemInput[];
}

/** The fields of a submitted line the revision service stores; the client's own delta is left out. */
export function revisionLine(item: ImmutableRevisionItemInput) {
  return {
    stockItemId: item.stockItemId,
    stockItemName: item.stockItemName,
    sourceLocationId: item.sourceLocationId,
    sourceLocationName: item.sourceLocationName,
    originalQuantity: item.originalQuantity,
    newQuantity: item.newQuantity,
  };
}

/** Writes the evidence and the audit entry of a new revision on the revision's own transaction. */
export function recordRevisionCreated(
  req: Request,
  companyId: number,
  submitted: SubmittedRevision
): AuditTxHook<ImmutableRevisionResult> {
  return async (tx, written) => {
    // Factory LAN server: the revision is recorded for the cloud in this transaction.
    await captureStockTransferRevisionTx(req, tx, written, {
      note: submitted.note ?? null,
      pending: submitted.pending,
      sourceLocationIdLimit: submitted.sourceLocationIdLimit,
      items: submitted.items.map((item) => ({
        ...revisionLine(item),
        sourceLocationName: item.sourceLocationName ?? null,
      })),
    });
    await auditRevision(
      req,
      companyId,
      written.revisionId,
      `transfer-${written.transferId}-revision-${written.revisionNumber}`,
      "create",
      {
        revisionNumber: { new: written.revisionNumber },
        status: { new: written.status },
        note: { new: submitted.note?.trim() || null },
        itemCount: { new: written.itemCount },
        route: { new: `${written.sourceLocationName} -> ${written.destinationLocationName}` },
        items: { new: revisionItemsForAudit(written.items) },
      },
      tx
    );
  };
}

/** Writes the evidence and the audit entry of an approval on the approval's own transaction. */
export function recordRevisionApproved(
  req: Request,
  companyId: number,
  revisionId: number
): AuditTxHook<ReviewImmutableRevisionResult> {
  return async (tx, written) => {
    await captureStockTransferRevisionReviewTx(req, tx, written, "approve", null);
    await auditRevision(
      req,
      companyId,
      revisionId,
      `transfer-${written.transferId}-revision-${written.revisionNumber}`,
      "approve",
      {
        revisionNumber: { new: written.revisionNumber },
        // A repeated approval is a no-op and never reaches this audit.
        status: { old: "pending", new: "approved" },
        changedItemCount: { new: written.changedItemCount },
        appliedRevisionCount: { new: written.appliedRevisionCount ?? 1 },
        totalAmount: { new: written.totalAmount },
        items: { new: written.items },
      },
      tx
    );
  };
}
