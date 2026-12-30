import type { Request } from "express";
import type { z } from "zod";
import type { AuditTxHook } from "../../lib/auditTxHook";
import type {
  approveImmutableStockTransferRevision,
  ImmutableRevisionResult,
} from "../../services/immutable-stock-transfer-revision-lifecycle/immutableStockTransferRevisionLifecycle";
import {
  captureStockTransferRevisionReviewTx,
  captureStockTransferRevisionTx,
} from "../../services/inventory/stockTransferWorkflowCapture";
import { auditRevision, revisionItemsForAudit } from "./immutableStockTransferRevisionRoutesHelpers";
import type { revisionSchema } from "./immutableStockTransferRevisionRoutesParts";

type RevisionLines = z.infer<typeof revisionSchema>["items"];
type ApprovedRevision = Awaited<ReturnType<typeof approveImmutableStockTransferRevision>>;

export function revisionInputItems(items: RevisionLines) {
  return items.map((item) => ({
    stockItemId: item.stockItemId,
    stockItemName: item.stockItemName,
    sourceLocationId: item.sourceLocationId,
    sourceLocationName: item.sourceLocationName ?? null,
    originalQuantity: item.originalQuantity,
    newQuantity: item.newQuantity,
  }));
}

/** Records a new revision for the factory LAN server and in the audit trail, in the revision's transaction. */
export function recordRevisionCreated(
  req: Request,
  companyId: number,
  sent: { note?: string | null; pending: boolean; sourceLocationIdLimit: number | null; items: RevisionLines }
): AuditTxHook<ImmutableRevisionResult> {
  return async (tx, written) => {
    await captureStockTransferRevisionTx(req, tx, written, {
      note: sent.note ?? null,
      pending: sent.pending,
      sourceLocationIdLimit: sent.sourceLocationIdLimit,
      items: revisionInputItems(sent.items),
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
        note: { new: sent.note?.trim() || null },
        itemCount: { new: written.itemCount },
        route: { new: `${written.sourceLocationName} -> ${written.destinationLocationName}` },
        items: { new: revisionItemsForAudit(written.items) },
      },
      tx
    );
  };
}

/** Records an approval the same way. A repeated approval is a no-op and never reaches this. */
export function recordRevisionApproved(
  req: Request,
  companyId: number,
  revisionId: number
): AuditTxHook<ApprovedRevision> {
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
