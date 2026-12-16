import { useMutation } from "@tanstack/react-query";
import type { OffloadDialogProps } from "./OffloadDialog";
import type { useOffloadDialogFormState } from "./useOffloadDialogFormState";
import {
  invalidateOffloadQueries,
  submitErpOffload,
  submitLinkedOffloadReceipt,
  submitSpOffload,
} from "./offloadDialogSubmit";

import type { useLinkedOffloadCorrection } from "./useLinkedOffloadCorrection";

function prepareOffloadSubmission(
  containerId: number,
  containerNumber: string,
  form: ReturnType<typeof useOffloadDialogFormState>,
  linked: ReturnType<typeof useLinkedOffloadCorrection>
) {
  const {
    recordChanges,
    locationId,
    offloadDate,
    duties,
    dutiesAccountId,
    transportFees,
    transportAccountId,
    additionalCharges,
    isSpCompany,
    spDutiesAmount,
    spDutiesMethod,
    spDutiesAgentId,
    spTransportAmount,
    spTransportMethod,
    spTransportAgentId,
    spStatusData,
  } = form;
  const {
    receiptId,
    receiptKey,
    linkedTrade,
    correcting,
    correctionAction,
    correctionReason,
    localChargeEvidence,
    confirmedLocalChargeCorrection,
    localChargesAllowed,
    receivingOptions,
    canSubmitLinkedReceipt,
  } = linked;
  // ── Derived SP accounts ───────────────────────────────────────────────────
  const spPrepaidExpAcct = (spStatusData?.spAccounts || []).find(
    (a: { subType: string }) => a.subType === "sp_prepaid_expenses"
  );
  const spHadiIcAcct = (spStatusData?.spAccounts || []).find(
    (a: { subType: string }) => a.subType === "sp_hadi_intercompany"
  );

  return {
    spPrepaidExpAcct,
    mutationFn: async () => {
      if (!recordChanges.allowed) throw new Error(recordChanges.reason ?? "");
      if (!locationId && !(correcting && correctionAction === "reverse")) throw new Error("Please select a location");
      if (linkedTrade)
        return await submitLinkedOffloadReceipt({
          linkedTrade,
          canSubmitLinkedReceipt,
          correcting,
          correctionAction,
          receiptId,
          offloadDate,
          correctionReason,
          confirmedLocalChargeCorrection,
          localChargeEvidence,
          inventoryAccountId: receivingOptions.data?.inventoryAccountId,
          locationId,
          localChargesAllowed,
          duties,
          dutiesAccountId,
          transportFees,
          transportAccountId,
          additionalCharges,
          containerNumber,
          receiptKey,
        });

      if (isSpCompany) {
        return await submitSpOffload({
          containerId,
          locationId,
          offloadDate,
          spDutiesAmount,
          spDutiesMethod,
          spDutiesAgentId,
          spTransportAmount,
          spTransportMethod,
          spTransportAgentId,
          spPrepaidExpAcct,
          spHadiIcAcct,
        });
      } else {
        return await submitErpOffload({
          containerId,
          locationId,
          offloadDate,
          duties,
          dutiesAccountId,
          transportFees,
          transportAccountId,
          additionalCharges,
        });
      }
    },
  };
}
export function useOffloadSubmission(
  {
    containerId,
    containerNumber,
    onOpenChange,
  }: Pick<OffloadDialogProps, "containerId" | "containerNumber" | "onOpenChange">,
  form: ReturnType<typeof useOffloadDialogFormState>,
  linked: ReturnType<typeof useLinkedOffloadCorrection>
) {
  const { recordChanges, setLocation, toast } = form;
  const { correcting, correctionAction, canSubmitLinkedReceipt } = linked;
  const { spPrepaidExpAcct, mutationFn } = prepareOffloadSubmission(containerId, containerNumber, form, linked);
  const offloadMutation = useMutation({
    mutationFn,
    onSuccess: () => {
      invalidateOffloadQueries(containerId);
      toast({
        title: correcting ? "Linked offload corrected" : "Container offloaded successfully",
        description: correcting
          ? correctionAction === "reverse"
            ? "Original receipt compensated; container returned to OTW."
            : "Original receipt compensated and replacement posted."
          : `Container ${containerNumber} has been offloaded to the selected location.`,
      });
      onOpenChange(false);
      setLocation("/containers");
    },
    onError: (error: Error) => {
      if ((error as { _handledGlobally?: boolean })?._handledGlobally) return;
      toast({ title: "Offload failed", description: error.message, variant: "destructive" });
    },
  });

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!recordChanges.allowed) return;
    if (!canSubmitLinkedReceipt) return;
    offloadMutation.mutate();
  };
  return { handleSubmit, offloadMutation, spPrepaidExpAcct };
}
