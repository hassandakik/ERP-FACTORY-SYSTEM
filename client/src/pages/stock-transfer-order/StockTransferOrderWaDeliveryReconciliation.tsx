/**
 * Phase 6 administrator review of the exact final Stock Transfer Order Excel
 * sent to the original approval group and receiving destination.
 */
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
  accepted: "Accepted by GREEN API",
  verified: "Manually verified in WhatsApp",
  sending: "Sending — do not retry",
  pending: "Queued to send",
  failed: "GREEN API upload failed",
  uncertain: "Unknown result — manual review required",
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
        <div className="min-w-0">
          <p className="font-medium text-sm">
            {delivery.recipientKind === "approval_group" ? "Approval group" : "Receiving destination"}
          </p>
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
        {canReconcile && (
          <Button
            size="sm"
            variant="outline"
            onClick={() => setEditing((v) => !v)}
            data-testid={"sto-wa-reconcile-" + delivery.recipientKind}
          >
            {editing ? "Close review" : "Review"}
          </Button>
        )}
      </div>
      <p className="text-xs text-muted-foreground">
        Automatic attempts: {delivery.attemptCount} · Manual retries: {delivery.manualRetryCount}/3
        {delivery.providerMessageId ? " · Provider ID: " + delivery.providerMessageId : ""}
      </p>
      {delivery.lastError && <p className="text-xs text-warning-soft-foreground">{delivery.lastError}</p>}
      {sameChat && delivery.recipientKind === "destination" && (
        <p className="text-xs text-muted-foreground">
          Shares the approval-group chat. Reconcile the approval group to avoid uploading twice.
        </p>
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

function DeliveryEvidenceHistory({ events }: { events: Audit[] }) {
  return (
    <div className="space-y-2">
      <p className="text-sm font-medium">Delivery evidence history</p>
      <div className="max-h-36 overflow-y-auto space-y-1">
        {events.slice(0, 12).map((event) => (
          <p key={event.id} className="text-xs text-muted-foreground">
            {new Date(event.occurredAt).toLocaleString()} · {event.eventType.replaceAll("_", " ")}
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
  const { selectedCompany } = useCompany();
  const details = useQuery<Reconciliation>({
    queryKey: [base + "/requests/" + batchId + "/deliveries", selectedCompany?.id],
    queryFn: async () => (await apiRequest("GET", base + "/requests/" + batchId + "/deliveries")).json(),
    enabled: !!selectedCompany?.id && Number.isSafeInteger(batchId) && batchId > 0,
    refetchInterval: 5_000,
  });
  if (details.isLoading) return <p className="text-xs text-muted-foreground">Loading delivery review…</p>;
  if (details.isError)
    return <p className="text-xs text-destructive">Could not load the delivery audit for this batch.</p>;
  const result = details.data;
  if (!result) return null;
  const other = (kind: Kind) => result.deliveries.find((d) => d.recipientKind !== kind);
  return (
    <div className="rounded-lg border p-3 space-y-3" data-testid="sto-wa-delivery-reconciliation">
      <div className="flex items-center justify-between">
        <p className="text-sm font-medium flex items-center gap-2">
          <ShieldCheck className="h-4 w-4" /> Approved Excel — delivery reconciliation
        </p>
        <Button
          size="icon"
          variant="ghost"
          onClick={() => {
            void details.refetch();
          }}
          title="Refresh delivery status"
        >
          <RefreshCw className="h-4 w-4" />
        </Button>
      </div>
      <p className="text-xs text-muted-foreground break-all">
        {result.batch.destinationName} · Batch {result.batch.batchKey}
      </p>
      <p className="text-xs text-muted-foreground">
        File: {result.workbook?.filename || "Waiting for workbook generation"}
        {result.workbook?.workbookSha256 ? " · SHA-256: " + result.workbook.workbookSha256.slice(0, 16) + "…" : ""}
      </p>
      {!result.deliveryEnabled && (
        <p className="text-xs text-warning-soft-foreground">
          Excel delivery worker is paused. Authorizing a retry queues it until processing resumes.
        </p>
      )}
      {result.batch.status !== "approved" && (
        <p className="text-xs">This batch is not approved; no final Excel should be sent.</p>
      )}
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
      <p className="text-xs text-muted-foreground">
        GREEN API acceptance is not a read receipt. Manual verification records administrator evidence separately,
        without fabricating a provider message ID.
      </p>
    </div>
  );
}
