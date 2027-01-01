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
import { invalidateLinkedTradeQueries } from "@/lib/invalidateLinkedTradeQueries";
import { apiRequest } from "@/lib/queryClient";
import type { OffloadDetailData } from "./offload-detail/OffloadDetailChargeRow";
import { voidAsync } from "@/lib/voidAsync";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { intercompanyCatalog, intercompanyText } from "@/i18n/catalog/intercompany";
import { saveErrorToast } from "@/lib/saveErrorToast";

type Action = "suspend" | "restore" | "correct-date" | "reverse";
type Submit = (intent: Action, auditReason: string, postingDate?: string) => void;

const dateCorrectionSchema = z.object({
  date: requiredText(),
});

function linkedOffloadToastTitle(data: { reversed?: boolean; optional?: boolean }) {
  if (data.reversed) return intercompanyText("intercompany.offloadReversedEnterThe");
  return data.optional
    ? intercompanyText("intercompany.linkedOffloadSuspended")
    : intercompanyText("intercompany.linkedOffloadUpdated");
}

function useLinkedReceiptSubmit(offload: OffloadDetailData, originalDay: string, closeDate: () => void) {
  const { t } = useModuleTranslation(intercompanyCatalog);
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
      await invalidateLinkedTradeQueries();
      if (data.reversed) {
        const po = offload.linkedDestinationPoId;
        navigate(po ? `/purchase-orders/${po}/edit` : `/containers/${offload.containerId}`);
      }
      toast({ title: linkedOffloadToastTitle(data) });
    },
    onError: saveErrorToast(toast, { title: t("intercompany.linkedOffloadNotChanged") }),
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
      title: intercompanyText("intercompany.reverseOffloadAndReturn"),
      description: offload.linkedPartialReturn
        ? intercompanyText("intercompany.reopenReturned")
        : intercompanyText("intercompany.thisRemovesTheOriginal"),
      confirmText: intercompanyText("intercompany.reverseOffload"),
      tone: "destructive",
      details: [
        { label: intercompanyText("intercompany.container"), value: offload.containerNumber },
        { label: intercompanyText("intercompany.bales"), value: offload.totalBales },
      ],
    })
  )
    submit(
      "reverse",
      offload.linkedPartialReturn
        ? `Reopen net purchase orders retaining credit ${offload.linkedPartialReturn.revisionId} version ${offload.linkedTradeVersion}`
        : "Reverse mistaken offload to enter corrected charges"
    );
}

interface ControlButtonsProps {
  offload: OffloadDetailData;
  permissions: LinkedReceiptPermissions;
  pending: boolean;
  submit: Submit;
  openDate: () => void;
}

function SuspendedReceiptButtons({ permissions, pending, submit }: ControlButtonsProps) {
  const { t } = useModuleTranslation(intercompanyCatalog);
  return (
    <>
      {permissions.canRestore && (
        <Button variant="outline" disabled={pending} onClick={() => submit("restore", "Restored from offload page")}>
          {t("intercompany.restore")}
        </Button>
      )}
      {permissions.canCompleteStockHold && (
        <Button
          variant="outline"
          disabled={pending}
          onClick={() => submit("suspend", "Completed stock suspension from offload page")}
        >
          {t("intercompany.completeStockSuspension")}
        </Button>
      )}
    </>
  );
}

function ActiveReceiptButtons({ offload, permissions, pending, submit, openDate }: ControlButtonsProps) {
  const { t } = useModuleTranslation(intercompanyCatalog);
  return (
    <>
      {permissions.canHold && (
        <Button variant="outline" disabled={pending} onClick={() => submit("suspend", "Suspended from offload page")}>
          {t("intercompany.suspend")}
        </Button>
      )}
      {permissions.canReverse && (
        <Button
          variant="destructive"
          disabled={pending}
          data-testid="button-reverse-linked-offload"
          onClick={voidAsync(() => confirmReverseOffload(offload, submit))}
        >
          {t("intercompany.reverseOffload")}
        </Button>
      )}
      {permissions.canEditDate && (
        <Button variant="outline" disabled={pending} onClick={openDate}>
          {t("intercompany.editOffloadDate")}
        </Button>
      )}
    </>
  );
}

function editDateDescription(offload: OffloadDetailData) {
  if (offload.linkedReceiptGitDateOnlyAvailable) return intercompanyText("intercompany.moveTheOffloadAnd");
  return offload.linkedReceiptPeriodic
    ? intercompanyText("intercompany.moveTheOffloadAnd2")
    : intercompanyText("intercompany.moveTheEffectiveOffload");
}

export function LinkedReceiptCorrectionControls({ offload }: { offload: OffloadDetailData }) {
  const { t } = useModuleTranslation(intercompanyCatalog);
  const [dateOpen, setDateOpen] = useState(false);
  const form = useFormDialogForm(dateCorrectionSchema, { date: "" });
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
        title={t("intercompany.editOffloadDate")}
        description={editDateDescription(offload)}
        resetValues={{ date: originalDay }}
        onSubmit={(values) =>
          submit("correct-date", `Correct linked offload date from ${originalDay} to ${values.date}`, values.date)
        }
        pending={pending}
        submit={{ disabled: !date || date === originalDay, label: t("intercompany.confirm") }}
        otherErrors="caller"
      >
        <FormTextField
          control={form.control}
          name="date"
          label={t("intercompany.newOffloadDate")}
          inputProps={{ type: "date" }}
        />
      </FormDialog>
    </>
  );
}
