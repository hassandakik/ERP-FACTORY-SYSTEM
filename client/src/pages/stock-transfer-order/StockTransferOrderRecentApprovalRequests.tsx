// Extracted from ./StockTransferOrderApprovalRequestPanel.tsx
import { AlertTriangle, XCircle } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { confirmAction } from "@/components/ConfirmHost";
import { StockTransferOrderWaDeliveryReconciliation } from "./StockTransferOrderWaDeliveryReconciliation";
import type { useStockTransferOrderApprovalRequestState } from "./useStockTransferOrderApprovalRequestState";
import type { UseQueryResult } from "@tanstack/react-query";
import type { StockTransferOrderWaSettings } from "@/pages/settings/StockTransferOrderApprovalSettings";
import type { Dispatch } from "react";
import type { SetStateAction } from "react";
import { voidAsync } from "@/lib/voidAsync";

export function StockTransferOrderRecentApprovalRequests({
  recent,
  config,
  setReviewBatchId,
  reviewBatchId,
  cancel,
}: {
  recent: ReturnType<typeof useStockTransferOrderApprovalRequestState>["recent"];
  config: UseQueryResult<StockTransferOrderWaSettings, Error>;
  setReviewBatchId: Dispatch<SetStateAction<number | null>>;
  reviewBatchId: number | null;
  cancel: ReturnType<typeof useStockTransferOrderApprovalRequestState>["cancel"];
}) {
  return (
    <div className="space-y-2">
      <h4 className="text-sm font-medium">Recent approval requests</h4>
      <div className="max-h-40 overflow-y-auto space-y-1">
        {recent.data?.batches.map((batch) => (
          <div key={batch.id} className="rounded-md border p-2 flex items-center justify-between gap-2 text-xs">
            <span className="min-w-0 flex-1">
              <span className="block truncate">
                {batch.destinationName} · {batch.orderCount} orders · {batch.revisionCount} revisions
              </span>
              {batch.reviewedByPhone && batch.reviewedAt && (
                <span className="block text-muted-foreground mt-0.5">
                  {batch.status === "approved" ? "Approved" : "Declined"} by WhatsApp {batch.reviewedByPhone}
                  {" · "}
                  {new Date(batch.reviewedAt).toLocaleString()}
                </span>
              )}
              {batch.status === "approved" && (batch.deliveries?.length || 0) > 0 && (
                <span className="block text-muted-foreground mt-1 space-y-1">
                  {batch.deliveries?.map((delivery) => (
                    <span key={delivery.recipientKind} className="block">
                      {delivery.recipientKind === "approval_group" ? "Approval group" : "Destination"}:{" "}
                      {delivery.status === "accepted"
                        ? "Accepted by GREEN API"
                        : delivery.status === "verified"
                          ? "Manually verified in WhatsApp"
                          : delivery.status === "sending"
                            ? "Sending…"
                            : delivery.status === "uncertain"
                              ? "Outcome unknown — verify in WhatsApp; no automatic retry"
                              : delivery.status === "failed"
                                ? "Upload rejected — retry queued if attempts remain"
                                : "Awaiting Excel"}
                      {delivery.status === "uncertain" && (
                        <AlertTriangle className="inline h-3 w-3 ms-1 text-warning-soft-foreground" />
                      )}
                    </span>
                  ))}
                </span>
              )}
            </span>
            {config.data?.canConfigure && batch.status === "approved" && (
              <Button
                variant="outline"
                size="sm"
                onClick={() => setReviewBatchId((current) => (current === batch.id ? null : batch.id))}
                data-testid={"sto-wa-review-batch-" + batch.id}
              >
                {reviewBatchId === batch.id ? "Close review" : "Reconcile"}
              </Button>
            )}
            <Badge variant="outline">{batch.status}</Badge>
            {config.data?.canConfigure && ["draft", "uncertain", "requested", "stale"].includes(batch.status) && (
              <Button
                size="sm"
                variant="ghost"
                disabled={cancel.isPending}
                onClick={voidAsync(async () => {
                  if (
                    await confirmAction({
                      title: "Cancel this approval request? Check WhatsApp delivery first.",
                      tone: "destructive",
                    })
                  ) {
                    cancel.mutate(batch.id);
                  }
                })}
              >
                <XCircle className="h-3 w-3 me-1" /> Cancel
              </Button>
            )}
          </div>
        ))}
      </div>
      {config.data?.canConfigure &&
        reviewBatchId !== null &&
        recent.data?.batches.some((batch) => batch.id === reviewBatchId && batch.status === "approved") && (
          <StockTransferOrderWaDeliveryReconciliation key={reviewBatchId} batchId={reviewBatchId} />
        )}
    </div>
  );
}
