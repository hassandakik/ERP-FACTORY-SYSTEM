import { useLocation } from "wouter";
import { confirmAction } from "@/components/ConfirmHost";
import { useRef, useState } from "react";
import { useMutation } from "@tanstack/react-query";
import { z } from "zod";
import { FormDialog } from "@/components/form-dialog/FormDialog";
import { FormTextField } from "@/components/form-dialog/FormDialogFields";
import { requiredText } from "@/components/form-dialog/formSchemas";
import { useFormDialogForm } from "@/components/form-dialog/useFormDialogForm";
import { Button } from "@/components/ui/button";
import { useToast } from "@/hooks/use-toast";
import { API } from "@/lib/api/endpoints";
import { apiRequest, queryClient } from "@/lib/queryClient";
import type { OffloadDetailData } from "./offload-detail/OffloadDetailChargeRow";
import { voidAsync } from "@/lib/voidAsync";

type Action = "suspend" | "restore" | "correct-date" | "reverse";

const dateCorrectionSchema = z.object({
  date: requiredText(),
  reason: z.string().trim().min(3, "Enter at least 3 characters."),
});

export function LinkedReceiptCorrectionControls({ offload }: { offload: OffloadDetailData }) {
  const [dateOpen, setDateOpen] = useState(false);
  const submitting = useRef(false);
  const form = useFormDialogForm(dateCorrectionSchema, { date: "", reason: "" });
  const { toast } = useToast();
  const [, navigate] = useLocation();
  const version = offload.linkedReceiptLifecycleVersion;
  const originalDay = String(offload.offloadedAt).slice(0, 10);
  const mutation = useMutation({
    mutationFn: async ({ intent, reason, postingDate }: { intent: Action; reason: string; postingDate?: string }) => {
      const response = await apiRequest("POST", `${API.offloads.root.path}/${offload.id}/toggle-optional`, {
        linkedReceipt: {
          action: intent,
          expectedVersion: version,
          expectedPostingDate: originalDay,
          ...(intent === "correct-date" ? { postingDate } : {}),
          ...(intent === "reverse" ? { confirmedErroneousCharges: true } : {}),
          reason,
        },
      });
      return response.json();
    },
    onSuccess: async (data) => {
      setDateOpen(false);
      if (data.reversed) navigate(`/containers/${offload.containerId}`);
      await queryClient.invalidateQueries({
        predicate: ({ queryKey }) =>
          /^\/api\/(offloads|containers|daybook|tracking|stats|inventory|stock|vouchers|ledger-accounts|accounts|account-statement)(\/|$)/.test(
            String(queryKey[0])
          ),
      });
      toast({
        title: data.reversed
          ? "Offload reversed — enter the corrected charges"
          : data.optional
            ? "Linked offload suspended"
            : "Linked offload updated",
      });
    },
    onError: (error: Error) =>
      toast({ title: "Linked offload not changed", description: error.message, variant: "destructive" }),
    onSettled: () => {
      submitting.current = false;
    },
  });
  const submit = (intent: Action, auditReason: string, postingDate?: string) => {
    if (submitting.current) return;
    submitting.current = true;
    mutation.mutate({ intent, reason: auditReason, postingDate });
  };
  const openDate = () => setDateOpen(true);
  const date = form.watch("date");
  const canHold = !!offload.linkedReceiptHoldAvailable && typeof version === "number";
  // A legacy stock-compensated suspension (version 2, not a hold) still restores through its verified path.
  const canRestore =
    !!offload.optional &&
    (offload.linkedReceiptHold ? canHold : !!offload.linkedReceiptCorrectionAvailable && version === 2);
  const canEditDate =
    !offload.optional &&
    (offload.linkedReceiptPeriodic
      ? canHold && (version === 1 || !!offload.linkedReceiptHold)
      : (!!offload.linkedReceiptCorrectionAvailable || !!offload.linkedReceiptGitDateOnlyAvailable) && version === 1);
  const canCompleteStockHold =
    canHold &&
    !!offload.optional &&
    !!offload.linkedReceiptHold &&
    !!offload.linkedReceiptPeriodic &&
    !offload.linkedReceiptStockSuspended;
  const canReverse = !!offload.linkedReceiptReverseAvailable && typeof version === "number" && !offload.optional;
  if (!canReverse && !canRestore && !canCompleteStockHold && !(canHold && !offload.optional) && !canEditDate)
    return null;
  return (
    <>
      {offload.optional ? (
        <>
          {canRestore && (
            <Button
              variant="outline"
              disabled={mutation.isPending}
              onClick={() => submit("restore", "Restored from offload page")}
            >
              Restore
            </Button>
          )}
          {canCompleteStockHold && (
            <Button
              variant="outline"
              disabled={mutation.isPending}
              onClick={() => submit("suspend", "Completed stock suspension from offload page")}
            >
              Complete stock suspension
            </Button>
          )}
        </>
      ) : (
        <>
          {canHold && (
            <Button
              variant="outline"
              disabled={mutation.isPending}
              onClick={() => submit("suspend", "Suspended from offload page")}
            >
              Suspend
            </Button>
          )}
          {canReverse && (
            <Button
              variant="destructive"
              disabled={mutation.isPending}
              data-testid="button-reverse-linked-offload"
              onClick={voidAsync(async () => {
                if (
                  await confirmAction({
                    title: "Reverse offload and return to OTW?",
                    description:
                      "This removes the original bales and landed cost from inventory and reverses the recorded local liability charges. Confirm only if the original postings were mistaken, not actual cash payments. The original purchase and supplier balance remain intact. You can offload again with corrected charges.",
                    confirmText: "Reverse Offload",
                    tone: "destructive",
                    details: [
                      { label: "Container", value: offload.containerNumber },
                      { label: "Bales", value: offload.totalBales },
                    ],
                  })
                )
                  submit("reverse", "Reverse mistaken offload to enter corrected charges");
              })}
            >
              Reverse Offload
            </Button>
          )}
          {canEditDate && (
            <Button variant="outline" disabled={mutation.isPending} onClick={openDate}>
              Edit Offload Date
            </Button>
          )}
        </>
      )}
      <FormDialog
        open={dateOpen}
        onOpenChange={setDateOpen}
        form={form}
        title="Edit Offload Date"
        description={
          offload.linkedReceiptGitDateOnlyAvailable
            ? "Move the offload and its journal to a different date in the same month. This one-time correction does not change stock, sales, or journal amounts."
            : offload.linkedReceiptPeriodic
              ? "Move the offload and its charge vouchers in Daybook. Stock and sales will not be changed."
              : "Move the effective offload and related journal postings to the selected date."
        }
        resetValues={{ date: originalDay, reason: "" }}
        onSubmit={(values) => submit("correct-date", values.reason.trim(), values.date)}
        pending={mutation.isPending}
        submitDisabled={!date || date === originalDay}
        submitLabel="Confirm"
        otherErrors="caller"
      >
        <FormTextField control={form.control} name="date" label="New offload date" inputProps={{ type: "date" }} />
        <FormTextField control={form.control} name="reason" label="Reason" inputProps={{ maxLength: 1000 }} />
      </FormDialog>
    </>
  );
}
