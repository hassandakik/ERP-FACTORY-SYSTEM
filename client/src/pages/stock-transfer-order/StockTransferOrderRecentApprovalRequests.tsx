// Extracted from ./StockTransferOrderApprovalRequestPanel.tsx
import { formatDateTime } from "@/lib/format";
import { AlertTriangle, XCircle } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { confirmAction } from "@/components/ConfirmHost";
import { StockTransferOrderWaDeliveryReconciliation } from "./StockTransferOrderWaDeliveryReconciliation";
import type { useStockTransferOrderApprovalRequestState } from "./useStockTransferOrderApprovalRequestState";
import type { UseQueryResult } from "@tanstack/react-query";
import type { StockTransferOrderWaSettings } from "@/pages/settings/StockTransferOrderApprovalSettings";
import type { Dispatch, SetStateAction } from "react";
import { voidAsync } from "@/lib/voidAsync";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { stockTransferOrderCatalog, stockTransferOrderText } from "@/i18n/catalog/stock-transfer-order";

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
  const { t } = useModuleTranslation(stockTransferOrderCatalog);
  return (
    <div className="space-y-2">
      <h4 className="text-sm font-medium">{t("stock-transfer-order.recentApprovalRequests")}</h4>
      <div className="max-h-40 overflow-y-auto space-y-1">
        {recent.data?.batches.map((batch) => (
          <div key={batch.id} className="rounded-md border p-2 flex items-center justify-between gap-2 text-xs">
            <ApprovalBatchSummary batch={batch} />
            {config.data?.canConfigure && batch.status === "approved" && (
              <Button
                variant="outline"
                size="sm"
                onClick={() => setReviewBatchId((current) => (current === batch.id ? null : batch.id))}
                data-testid={"sto-wa-review-batch-" + batch.id}
              >
                {reviewBatchId === batch.id
                  ? t("stock-transfer-order.closeReview")
                  : t("stock-transfer-order.reconcile")}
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
                      title: t("stock-transfer-order.cancelThisApprovalRequest"),
                      tone: "destructive",
                    })
                  ) {
                    cancel.mutate(batch.id);
                  }
                })}
              >
                <XCircle className="h-3 w-3 me-1" /> {t("stock-transfer-order.cancel")}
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

function ApprovalBatchSummary({
  batch,
}: {
  batch: NonNullable<ReturnType<typeof useStockTransferOrderApprovalRequestState>["recent"]["data"]>["batches"][number];
}) {
  const { tNode, t } = useModuleTranslation(stockTransferOrderCatalog);
  return (
    <span className="min-w-0 flex-1">
      <span className="block truncate">
        {tNode("stock-transfer-order.ordersRevisions", {
          destinationName: batch.destinationName,
          orderCount: batch.orderCount,
          revisionCount: batch.revisionCount,
        })}
      </span>
      {batch.reviewedByPhone && batch.reviewedAt && (
        <span className="block text-muted-foreground mt-0.5">
          {tNode("stock-transfer-order.byWhatsapp", {
            value:
              batch.status === "approved" ? t("stock-transfer-order.approved") : t("stock-transfer-order.declined"),
            reviewedByPhone: batch.reviewedByPhone,
            value2: formatDateTime(batch.reviewedAt),
          })}
        </span>
      )}
      {batch.status === "approved" && (batch.deliveries?.length || 0) > 0 && (
        <span className="block text-muted-foreground mt-1 space-y-1">
          {batch.deliveries?.map((delivery) => (
            <span key={delivery.recipientKind} className="block">
              {delivery.recipientKind === "approval_group"
                ? t("stock-transfer-order.approvalGroup")
                : t("stock-transfer-order.destination2")}
              : {deliveryLabel(delivery.status)}
              {delivery.status === "uncertain" && (
                <AlertTriangle className="inline h-3 w-3 ms-1 text-warning-soft-foreground" />
              )}
            </span>
          ))}
        </span>
      )}
    </span>
  );
}

function deliveryLabel(status: string) {
  if (status === "accepted") return stockTransferOrderText("stock-transfer-order.acceptedByGreenApi");
  if (status === "verified") return stockTransferOrderText("stock-transfer-order.manuallyVerifiedInWhatsapp");
  if (status === "sending") return "Sending…";
  if (status === "uncertain") return stockTransferOrderText("stock-transfer-order.outcomeUnknownVerifyIn");
  if (status === "failed") return stockTransferOrderText("stock-transfer-order.uploadRejectedRetryQueued");
  return stockTransferOrderText("stock-transfer-order.awaitingExcel");
}
