import { useRecordChangeMutation } from "@/hooks/useRecordChangeMutation";
import { useLocation } from "wouter";
import { confirmAction } from "@/components/ConfirmHost";
import { useRef, useState } from "react";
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
type Submit = (intent: Action, auditReason: string, postingDate?: string) => void;

const dateCorrectionSchema = z.object({
  date: requiredText(),
  reason: z.string().trim().min(3, "Enter at least 3 characters."),
});

function invalidateLinkedOffloadQueries() {
  return queryClient.invalidateQueries({
    predicate: ({ queryKey }) =>
      /^\/api\/(offloads|containers|daybook|tracking|stats|inventory|stock|vouchers|ledger-accounts|accounts|account-statement)(\/|$)/.test(
        String(queryKey[0])
      ),
  });
}

function linkedOffloadToastTitle(data: { reversed?: boolean; optional?: boolean }) {
  if (data.reversed) return "Offload reversed — enter the corrected charges";
  return data.optional ? "Linked offload suspended" : "Linked offload updated";
}

function useLinkedReceiptSubmit(offload: OffloadDetailData, originalDay: string, closeDate: () => void) {
  const submitting = useRef(false);
  const { toast } = useToast();
  const [, navigate] = useLocation();
  const version = offload.linkedReceiptLifecycleVersion;
  const mutation = useRecordChangeMutation({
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
      closeDate();
      if (data.reversed) navigate(`/containers/${offload.containerId}`);
      await invalidateLinkedOffloadQueries();
      toast({ title: linkedOffloadToastTitle(data) });
    },
    onError: (error: Error) =>
      toast({ title: "Linked offload not changed", description: error.message, variant: "destructive" }),
    onSettled: () => {
      submitting.current = false;
    },
  });
  const submit: Submit = (intent, auditReason, postingDate) => {
    if (submitting.current) return;
    submitting.current = true;
    mutation.mutate({ intent, reason: auditReason, postingDate });
  };
  return { pending: mutation.isPending, submit };
}

// A legacy stock-compensated suspension (version 2, not a hold) still restores through its verified path.
function canRestoreReceipt(offload: OffloadDetailData, canHold: boolean, version: number | undefined) {
  return (
    !!offload.optional &&
    (offload.linkedReceiptHold ? canHold : !!offload.linkedReceiptCorrectionAvailable && version === 2)
  );
}

function canEditReceiptDate(offload: OffloadDetailData, canHold: boolean, version: number | undefined) {
  return (
    !offload.optional &&
    (offload.linkedReceiptPeriodic
      ? canHold && (version === 1 || !!offload.linkedReceiptHold)
      : (!!offload.linkedReceiptCorrectionAvailable || !!offload.linkedReceiptGitDateOnlyAvailable) && version === 1)
  );
}

function linkedReceiptPermissions(offload: OffloadDetailData) {
  const version = offload.linkedReceiptLifecycleVersion;
  const canHold = !!offload.linkedReceiptHoldAvailable && typeof version === "number";
  const canCompleteStockHold =
    canHold &&
    !!offload.optional &&
    !!offload.linkedReceiptHold &&
    !!offload.linkedReceiptPeriodic &&
    !offload.linkedReceiptStockSuspended;
  return {
    canHold,
    canRestore: canRestoreReceipt(offload, canHold, version),
    canEditDate: canEditReceiptDate(offload, canHold, version),
    canCompleteStockHold,
    canReverse: !!offload.linkedReceiptReverseAvailable && typeof version === "number" && !offload.optional,
  };
}

type LinkedReceiptPermissions = ReturnType<typeof linkedReceiptPermissions>;

function hasAnyLinkedReceiptControl(p: LinkedReceiptPermissions, optional: boolean) {
  return p.canReverse || p.canRestore || p.canCompleteStockHold || (p.canHold && !optional) || p.canEditDate;
}

async function confirmReverseOffload(offload: OffloadDetailData, submit: Submit) {
  if (
    await confirmAction({
      title: "Reverse offload and return to OTW?",
      description:
        "This removes the original bales and landed cost from inventory and reverses the recorded local liability charges. Confirm only if the original postings were mistaken, not actual cash payments. The correction is recorded on the original open accounting date. Later stock movements, the original purchase and supplier balance remain intact. You can offload again with corrected charges.",
      confirmText: "Reverse Offload",
      tone: "destructive",
      details: [
        { label: "Container", value: offload.containerNumber },
        { label: "Bales", value: offload.totalBales },
      ],
    })
  )
    submit("reverse", "Reverse mistaken offload to enter corrected charges");
}

interface ControlButtonsProps {
  offload: OffloadDetailData;
  permissions: LinkedReceiptPermissions;
  pending: boolean;
  submit: Submit;
  openDate: () => void;
}

function SuspendedReceiptButtons({ permissions, pending, submit }: ControlButtonsProps) {
  return (
    <>
      {permissions.canRestore && (
        <Button variant="outline" disabled={pending} onClick={() => submit("restore", "Restored from offload page")}>
          Restore
        </Button>
      )}
      {permissions.canCompleteStockHold && (
        <Button
          variant="outline"
          disabled={pending}
          onClick={() => submit("suspend", "Completed stock suspension from offload page")}
        >
          Complete stock suspension
        </Button>
      )}
    </>
  );
}

function ActiveReceiptButtons({ offload, permissions, pending, submit, openDate }: ControlButtonsProps) {
  return (
    <>
      {permissions.canHold && (
        <Button variant="outline" disabled={pending} onClick={() => submit("suspend", "Suspended from offload page")}>
          Suspend
        </Button>
      )}
      {permissions.canReverse && (
        <Button
          variant="destructive"
          disabled={pending}
          data-testid="button-reverse-linked-offload"
          onClick={voidAsync(() => confirmReverseOffload(offload, submit))}
        >
          Reverse Offload
        </Button>
      )}
      {permissions.canEditDate && (
        <Button variant="outline" disabled={pending} onClick={openDate}>
          Edit Offload Date
        </Button>
      )}
    </>
  );
}

function editDateDescription(offload: OffloadDetailData) {
  if (offload.linkedReceiptGitDateOnlyAvailable)
    return "Move the offload and its journal to a different date in the same month. This one-time correction does not change stock, sales, or journal amounts.";
  return offload.linkedReceiptPeriodic
    ? "Move the offload and its charge vouchers in Daybook. Stock and sales will not be changed."
    : "Move the effective offload and related journal postings to the selected date.";
}

export function LinkedReceiptCorrectionControls({ offload }: { offload: OffloadDetailData }) {
  const [dateOpen, setDateOpen] = useState(false);
  const form = useFormDialogForm(dateCorrectionSchema, { date: "", reason: "" });
  const originalDay = String(offload.offloadedAt).slice(0, 10);
  const { pending, submit } = useLinkedReceiptSubmit(offload, originalDay, () => setDateOpen(false));
  const openDate = () => setDateOpen(true);
  const date = form.watch("date");
  const permissions = linkedReceiptPermissions(offload);
  if (!hasAnyLinkedReceiptControl(permissions, !!offload.optional)) return null;
  const buttonProps = { offload, permissions, pending, submit, openDate };
  return (
    <>
      {offload.optional ? <SuspendedReceiptButtons {...buttonProps} /> : <ActiveReceiptButtons {...buttonProps} />}
      <FormDialog
        open={dateOpen}
        onOpenChange={setDateOpen}
        form={form}
        title="Edit Offload Date"
        description={editDateDescription(offload)}
        resetValues={{ date: originalDay, reason: "" }}
        onSubmit={(values) => submit("correct-date", values.reason.trim(), values.date)}
        pending={pending}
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
