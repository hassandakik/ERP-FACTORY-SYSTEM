/**
 * The administrator review form for one uncertain or failed final Stock
 * Transfer Order Excel delivery: what was checked, and either a manual
 * verification or one controlled retry.
 */
import { useState, type ReactNode } from "react";
import { useMutation } from "@tanstack/react-query";
import { Loader2 } from "lucide-react";
import { useToast } from "@/hooks/use-toast";
import { API } from "@/lib/api/endpoints";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { getErrorDetails } from "@shared/errorUtils";
import { confirmAction } from "@/components/ConfirmHost";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { voidAsync } from "@/lib/voidAsync";

export type Kind = "approval_group" | "destination";
export type Delivery = {
  id: number;
  recipientKind: Kind;
  recipientChatId: string;
  status: "pending" | "sending" | "accepted" | "failed" | "uncertain" | "verified";
  attemptCount: number;
  manualRetryCount: number;
  providerMessageId: string | null;
  workbookSha256: string | null;
  filename: string | null;
  acceptedAt: string | null;
  updatedAt: string | null;
  lastError: string | null;
};
type ReconcileAction = "verify_delivered" | "authorize_retry";

export const deliveryReviewBase = API.stockTransferOrder.waApproval.path;

export function useDeliveryReviewForm() {
  const [action, setAction] = useState<ReconcileAction>("verify_delivered");
  const [reason, setReason] = useState("");
  const [checkedChat, setCheckedChat] = useState(false);
  const [checkedProvider, setCheckedProvider] = useState(false);
  const [checkedResult, setCheckedResult] = useState(false);
  const [acknowledged, setAcknowledged] = useState(false);
  const reset = () => {
    setReason("");
    setCheckedChat(false);
    setCheckedProvider(false);
    setCheckedResult(false);
    setAcknowledged(false);
  };
  return {
    action,
    setAction,
    reason,
    setReason,
    checkedChat,
    setCheckedChat,
    checkedProvider,
    setCheckedProvider,
    checkedResult,
    setCheckedResult,
    acknowledged,
    setAcknowledged,
    reset,
  };
}

type ReviewForm = ReturnType<typeof useDeliveryReviewForm>;

export function useReconcileDelivery(batchId: number, delivery: Delivery, form: ReviewForm, onSaved: () => void) {
  const { toast } = useToast();
  const { action } = form;
  return useMutation({
    mutationFn: async () =>
      (
        await apiRequest(
          "POST",
          deliveryReviewBase + "/requests/" + batchId + "/deliveries/" + delivery.recipientKind + "/reconcile",
          {
            action,
            expectedStatus: delivery.status,
            reason: form.reason.trim(),
            checkedWhatsApp: form.checkedChat,
            checkedProvider: form.checkedProvider,
            confirmedDelivered: action === "verify_delivered" && form.checkedResult,
            confirmedNotDelivered: action === "authorize_retry" && form.checkedResult,
            acknowledgeDuplicateRisk: action === "authorize_retry" && form.acknowledged,
          }
        )
      ).json(),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: [deliveryReviewBase + "/recent"] });
      void queryClient.invalidateQueries({ queryKey: [deliveryReviewBase + "/requests/" + batchId + "/deliveries"] });
      toast({
        title: action === "verify_delivered" ? "Delivery manually verified" : "One controlled retry queued",
        description:
          action === "authorize_retry"
            ? "The original approved Excel and recipient are preserved."
            : "A verification audit was recorded; this does not claim a GREEN API message ID.",
      });
      onSaved();
    },
    onError: (error) =>
      toast({
        title: "Review was not saved",
        description: getErrorDetails(error).message,
        variant: "destructive",
      }),
  });
}

function ReviewCheckbox(props: {
  id: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
  children: ReactNode;
}) {
  return (
    <div className="flex items-center gap-2">
      <Checkbox id={props.id} checked={props.checked} onCheckedChange={(v) => props.onChange(v === true)} />
      <Label htmlFor={props.id} className="text-xs">
        {props.children}
      </Label>
    </div>
  );
}

function ReviewActionChoice({ form, canRetry }: { form: ReviewForm; canRetry: boolean }) {
  return (
    <div className="flex flex-wrap gap-2">
      <Button
        size="sm"
        variant={form.action === "verify_delivered" ? "default" : "outline"}
        onClick={() => {
          form.setAction("verify_delivered");
          form.setCheckedResult(false);
          form.setAcknowledged(false);
        }}
      >
        I found the file
      </Button>
      <Button
        size="sm"
        variant={form.action === "authorize_retry" ? "default" : "outline"}
        disabled={!canRetry}
        onClick={() => {
          form.setAction("authorize_retry");
          form.setCheckedResult(false);
        }}
      >
        File not found — authorize retry
      </Button>
    </div>
  );
}

function reviewIncomplete(form: ReviewForm, canRetry: boolean): boolean {
  return (
    !form.checkedChat ||
    !form.checkedProvider ||
    !form.checkedResult ||
    form.reason.trim().length < 20 ||
    form.reason.trim().length > 500 ||
    (form.action === "authorize_retry" && (!form.acknowledged || !canRetry))
  );
}

export function DeliveryReviewForm(props: {
  delivery: Delivery;
  form: ReviewForm;
  canRetry: boolean;
  pending: boolean;
  onConfirm: () => void;
}) {
  const { delivery, form } = props;
  const { action } = form;
  return (
    <div className="border-t pt-3 space-y-3">
      <p className="text-xs text-warning-soft-foreground">
        An uncertain file may already be in WhatsApp. Check the exact batch, recipient, filename, and provider history
        before changing its status.
      </p>
      <ReviewActionChoice form={form} canRetry={props.canRetry} />
      <ReviewCheckbox id={"sto-chat-" + delivery.id} checked={form.checkedChat} onChange={form.setCheckedChat}>
        I checked the exact WhatsApp recipient chat and batch filename.
      </ReviewCheckbox>
      <ReviewCheckbox
        id={"sto-provider-" + delivery.id}
        checked={form.checkedProvider}
        onChange={form.setCheckedProvider}
      >
        I checked GREEN API message history for this recipient.
      </ReviewCheckbox>
      <ReviewCheckbox id={"sto-result-" + delivery.id} checked={form.checkedResult} onChange={form.setCheckedResult}>
        {action === "verify_delivered"
          ? "I verified the exact approved Excel is in this WhatsApp chat."
          : "I could not find the approved Excel in the recipient chat or provider history."}
      </ReviewCheckbox>
      {action === "authorize_retry" && (
        <ReviewCheckbox id={"sto-risk-" + delivery.id} checked={form.acknowledged} onChange={form.setAcknowledged}>
          I understand an earlier send may have succeeded; retrying may produce a duplicate.
        </ReviewCheckbox>
      )}
      <div className="space-y-1">
        <Label>What did you verify? (20–500 characters, saved in audit history)</Label>
        <Textarea
          rows={3}
          value={form.reason}
          onChange={(event) => form.setReason(event.target.value)}
          placeholder="Where you checked, what batch/file you looked for, and the result"
          data-testid="sto-wa-review-evidence"
        />
      </div>
      <Button
        size="sm"
        disabled={props.pending || reviewIncomplete(form, props.canRetry)}
        onClick={voidAsync(async () => {
          if (
            await confirmAction({
              title:
                action === "verify_delivered"
                  ? "Mark this exact approved Excel as manually verified?"
                  : "Authorize a possible duplicate WhatsApp upload after review?",
              tone: action === "authorize_retry" ? "destructive" : "default",
            })
          )
            props.onConfirm();
        })}
        data-testid="sto-wa-confirm-reconciliation"
      >
        {props.pending && <Loader2 className="h-4 w-4 me-2 animate-spin" />}
        {action === "verify_delivered" ? "Record manual verification" : "Authorize one retry"}
      </Button>
    </div>
  );
}
