import type { Request } from "express";
import type { z } from "zod";
import type { AuditTxHook } from "../../lib/auditTxHook";
import type {
  ImmutableRevisionResult,
  ReviewImmutableRevisionResult,
} from "../../services/immutable-stock-transfer-revision-lifecycle/immutableStockTransferRevisionLifecycle";
import {
  captureStockTransferRevisionReviewTx,
  captureStockTransferRevisionTx,
} from "../../services/inventory/stockTransferWorkflowCapture";
import { auditRevision, revisionItemsForAudit } from "./immutableStockTransferRevisionRoutesHelpers";
import type { revisionSchema } from "./immutableStockTransferRevisionRoutesParts";

/** What a new revision asks for, as the route validated it. */
interface RequestedRevision {
  note?: string | null;
  pending: boolean;
  sourceLocationIdLimit: number | null;
  items: z.infer<typeof revisionSchema>["items"];
}

/** The items a revision is created from: the request's rows without its own delta. */
export function requestedRevisionItems(items: RequestedRevision["items"]) {
  return items.map((item) => ({
    stockItemId: item.stockItemId,
    stockItemName: item.stockItemName,
    sourceLocationId: item.sourceLocationId,
    sourceLocationName: item.sourceLocationName,
    originalQuantity: item.originalQuantity,
    newQuantity: item.newQuantity,
  }));
}

/** Records a created revision for the cloud and in the audit log, on the revision's transaction. */
export function recordCreatedRevision(
  req: Request,
  companyId: number,
  revision: RequestedRevision
): AuditTxHook<ImmutableRevisionResult> {
  return async (tx, written) => {
    // Factory LAN server: the revision is recorded for the cloud in this transaction.
    await captureStockTransferRevisionTx(req, tx, written, {
      note: revision.note ?? null,
      pending: revision.pending,
      sourceLocationIdLimit: revision.sourceLocationIdLimit,
      items: revision.items.map((item) => ({
        stockItemId: item.stockItemId,
        stockItemName: item.stockItemName,
        sourceLocationId: item.sourceLocationId,
        sourceLocationName: item.sourceLocationName ?? null,
        originalQuantity: item.originalQuantity,
        newQuantity: item.newQuantity,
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
        note: { new: revision.note?.trim() || null },
        itemCount: { new: written.itemCount },
        route: {
          new: `${written.sourceLocationName} -> ${written.destinationLocationName}`,
        },
        items: { new: revisionItemsForAudit(written.items) },
      },
      tx
    );
  };
}

/** Records an approval for the cloud and in the audit log, on the approval's transaction. */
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
