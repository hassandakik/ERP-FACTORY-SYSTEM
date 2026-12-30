/** What each stock transfer revision writes with it, in its own transaction: the cloud record and the audit. */
import type { Request } from "express";
import type { z } from "zod";
import type { AuditTxHook } from "../../lib/auditTxHook";
import type {
  ReviewImmutableRevisionResult,
  ImmutableRevisionResult,
} from "../../services/immutable-stock-transfer-revision-lifecycle/immutableStockTransferRevisionLifecycle";
import {
  captureStockTransferRevisionReviewTx,
  captureStockTransferRevisionTx,
} from "../../services/inventory/stockTransferWorkflowCapture";
import { auditRevision, revisionItemsForAudit } from "./immutableStockTransferRevisionRoutesHelpers";
import type { revisionSchema } from "./immutableStockTransferRevisionRoutesParts";

type RevisionItems = z.output<typeof revisionSchema>["items"];

/** The submitted lines without the client's own `delta`; the service works that out. */
export function revisionLines(items: RevisionItems) {
  return items.map((item) => ({
    stockItemId: item.stockItemId,
    stockItemName: item.stockItemName,
    sourceLocationId: item.sourceLocationId,
    sourceLocationName: item.sourceLocationName ?? null,
    originalQuantity: item.originalQuantity,
    newQuantity: item.newQuantity,
  }));
}

export function recordCreatedRevision(
  req: Request,
  companyId: number,
  submitted: { note?: string | null; pending: boolean; sourceLocationIdLimit: number | null; items: RevisionItems }
): AuditTxHook<ImmutableRevisionResult> {
  return async (tx, written) => {
    // Factory LAN server: the revision is recorded for the cloud in this transaction.
    await captureStockTransferRevisionTx(req, tx, written, {
      note: submitted.note ?? null,
      pending: submitted.pending,
      sourceLocationIdLimit: submitted.sourceLocationIdLimit,
      items: revisionLines(submitted.items),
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

export function recordApprovedRevision(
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
