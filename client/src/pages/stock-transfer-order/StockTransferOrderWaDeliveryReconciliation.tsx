/**
 * Phase 6 administrator review of the exact final Stock Transfer Order Excel
 * sent to the original approval group and receiving destination.
 */
import { CodeLabel } from "@/components/CodeLabel";
import { formatDateTime } from "@/lib/format";
import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { AlertTriangle, CheckCircle2, RefreshCw, ShieldCheck } from "lucide-react";
import { useCompany } from "@/contexts/CompanyContext";
import { apiRequest } from "@/lib/queryClient";
import { Button } from "@/components/ui/button";
import {
  DeliveryReviewForm,
  deliveryReviewBase,
  useDeliveryReviewForm,
  useReconcileDelivery,
  type Delivery,
  type Kind,
} from "./StockTransferOrderWaDeliveryReview";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { stockTransferOrderText, stockTransferOrderCatalog } from "@/i18n/catalog/stock-transfer-order";

type Audit = {
  id: number;
  eventType: string;
  occurredAt: string;
  details?: {
    reason?: string;
    administratorId?: string;
    recipientKind?: Kind;
    sameChatDeduplicated?: boolean;
    attempt?: number;
  };
};
type Reconciliation = {
  batch: {
    id: number;
    batchKey: string;
    status: string;
    destinationName: string;
    requestMessageId: string | null;
    reviewedAt: string | null;
  };
  deliveries: Delivery[];
  events: Audit[];
  workbook: { filename: string | null; snapshotSha256: string; workbookSha256: string | null } | null;
  deliveryEnabled: boolean;
};

const base = deliveryReviewBase;

const statusText: Record<Delivery["status"], string> = {
  get accepted() {
    return stockTransferOrderText("stock-transfer-order.acceptedByGreenApi");
  },
  get verified() {
    return stockTransferOrderText("stock-transfer-order.manuallyVerifiedInWhatsapp");
  },
  get sending() {
    return stockTransferOrderText("stock-transfer-order.sendingDoNotRetry");
  },
  get pending() {
    return stockTransferOrderText("stock-transfer-order.queuedToSend");
  },
  get failed() {
    return stockTransferOrderText("stock-transfer-order.greenApiUploadFailed");
  },
  get uncertain() {
    return stockTransferOrderText("stock-transfer-order.unknownResultManualReview");
  },
};

function DeliveryReviewRow({
  batchId,
  delivery,
  other,
  onCompleted,
}: {
  batchId: number;
  delivery: Delivery;
  other?: Delivery;
  onCompleted: () => void;
}) {
  const { t, tNode } = useModuleTranslation(stockTransferOrderCatalog);
  const form = useDeliveryReviewForm();
  const [editing, setEditing] = useState(false);
  const sameChat = other?.recipientChatId === delivery.recipientChatId;
  const eligible = delivery.status === "uncertain" || delivery.status === "failed";
  const canReconcile = eligible && !(delivery.recipientKind === "destination" && sameChat);
  const canRetry = delivery.manualRetryCount < 3;
  const mutation = useReconcileDelivery(batchId, delivery, form, () => {
    setEditing(false);
    form.reset();
    onCompleted();
  });
  return (
    <div className="rounded-lg border p-3 space-y-2" data-testid={"sto-wa-delivery-" + delivery.recipientKind}>
      <div className="flex justify-between gap-2 items-start">
        <DeliveryStatus delivery={delivery} />
        {canReconcile && (
          <Button
            size="sm"
            variant="outline"
            onClick={() => setEditing((v) => !v)}
            data-testid={"sto-wa-reconcile-" + delivery.recipientKind}
          >
            {editing ? t("stock-transfer-order.closeReview") : t("stock-transfer-order.review")}
          </Button>
        )}
      </div>
      <p className="text-xs text-muted-foreground">
        {tNode("stock-transfer-order.automaticAttempts", {
          attemptCount: delivery.attemptCount,
          manualRetryCount: delivery.manualRetryCount,
          value: delivery.providerMessageId
            ? stockTransferOrderText("stock-transfer-order.providerIdProvidermessageid", {
                providerMessageId: delivery.providerMessageId,
              })
            : "",
        })}
      </p>
      {delivery.lastError && <p className="text-xs text-warning-soft-foreground">{delivery.lastError}</p>}
      {sameChat && delivery.recipientKind === "destination" && (
        <p className="text-xs text-muted-foreground">{t("stock-transfer-order.sharesApprovalGroup")}</p>
      )}
      {editing && canReconcile && (
        <DeliveryReviewForm
          delivery={delivery}
          form={form}
          canRetry={canRetry}
          pending={mutation.isPending}
          onConfirm={() => mutation.mutate()}
        />
      )}
    </div>
  );
}

function DeliveryStatus({ delivery }: { delivery: Delivery }) {
  return (
    <div className="min-w-0">
      <ApprovalGroupNote delivery={delivery} />
      <p className="font-mono text-xs text-muted-foreground break-all">{delivery.recipientChatId}</p>
      <p className="text-xs font-medium mt-1">
        {delivery.status === "uncertain" && (
          <AlertTriangle className="inline h-3.5 w-3.5 text-warning-soft-foreground me-1" />
        )}
        {["accepted", "verified"].includes(delivery.status) && (
          <CheckCircle2 className="inline h-3.5 w-3.5 text-success-soft-foreground me-1" />
        )}
        {statusText[delivery.status]}
      </p>
    </div>
  );
}

function ApprovalGroupNote({ delivery }: { delivery: Delivery }) {
  const { t } = useModuleTranslation(stockTransferOrderCatalog);
  return (
    <p className="font-medium text-sm">
      {delivery.recipientKind === "approval_group"
        ? t("stock-transfer-order.approvalGroup")
        : t("stock-transfer-order.receivingDestination")}
    </p>
  );
}

function DeliveryEvidenceHistory({ events }: { events: Audit[] }) {
  const { t } = useModuleTranslation(stockTransferOrderCatalog);
  return (
    <div className="space-y-2">
      <p className="text-sm font-medium">{t("stock-transfer-order.deliveryEvidence")}</p>
      <div className="max-h-36 overflow-y-auto space-y-1">
        {events.slice(0, 12).map((event) => (
          <p key={event.id} className="text-xs text-muted-foreground">
            {formatDateTime(event.occurredAt)} · <CodeLabel code={event.eventType} />
            {event.details?.recipientKind ? " · " + event.details.recipientKind : ""}
            {event.details?.administratorId ? " · by " + event.details.administratorId : ""}
            {event.details?.reason ? " · " + event.details.reason : ""}
          </p>
        ))}
      </div>
    </div>
  );
}

export function StockTransferOrderWaDeliveryReconciliation({ batchId }: { batchId: number }) {
  const { t, tNode } = useModuleTranslation(stockTransferOrderCatalog);
  const { selectedCompany } = useCompany();
  const details = useQuery<Reconciliation>({
    queryKey: [base + "/requests/" + batchId + "/deliveries", selectedCompany?.id],
    queryFn: async () => (await apiRequest("GET", base + "/requests/" + batchId + "/deliveries")).json(),
    enabled: !!selectedCompany?.id && Number.isSafeInteger(batchId) && batchId > 0,
    refetchInterval: 5_000,
  });
  if (details.isLoading)
    return <p className="text-xs text-muted-foreground">{t("stock-transfer-order.loadingDelivery")}</p>;
  if (details.isError)
    return <p className="text-xs text-destructive">{t("stock-transfer-order.couldNotLoadDelivery")}</p>;
  const result = details.data;
  if (!result) return null;
  const other = (kind: Kind) => result.deliveries.find((d) => d.recipientKind !== kind);
  return (
    <div className="rounded-lg border p-3 space-y-3" data-testid="sto-wa-delivery-reconciliation">
      <div className="flex items-center justify-between">
        <p className="text-sm font-medium flex items-center gap-2">
          <ShieldCheck className="h-4 w-4" /> {t("stock-transfer-order.approvedExcel")}
        </p>
        <Button
          size="icon"
          variant="ghost"
          onClick={() => {
            void details.refetch();
          }}
          title={t("stock-transfer-order.refreshDelivery")}
        >
          <RefreshCw className="h-4 w-4" />
        </Button>
      </div>
      <p className="text-xs text-muted-foreground break-all">
        {tNode("stock-transfer-order.batchLabel", {
          destinationName: result.batch.destinationName,
          batchKey: result.batch.batchKey,
        })}
      </p>
      <p className="text-xs text-muted-foreground">
        {tNode("stock-transfer-order.file", {
          filename: result.workbook?.filename || t("stock-transfer-order.waitingWorkbook"),
          value: result.workbook?.workbookSha256
            ? " · SHA-256: " + result.workbook.workbookSha256.slice(0, 16) + "…"
            : "",
        })}
      </p>
      {!result.deliveryEnabled && (
        <p className="text-xs text-warning-soft-foreground">{t("stock-transfer-order.excelDeliveryWorker")}</p>
      )}
      {result.batch.status !== "approved" && <p className="text-xs">{t("stock-transfer-order.batchNotApprovedNo")}</p>}
      <div className="space-y-2">
        {result.deliveries.map((delivery) => (
          <DeliveryReviewRow
            key={delivery.id}
            batchId={batchId}
            delivery={delivery}
            other={other(delivery.recipientKind)}
            onCompleted={() => {
              void details.refetch();
            }}
          />
        ))}
      </div>
      {result.events.length > 0 && <DeliveryEvidenceHistory events={result.events} />}
      <p className="text-xs text-muted-foreground">{t("stock-transfer-order.greenApiAcceptance")}</p>
    </div>
  );
}
