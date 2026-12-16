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
  // ── Derived SP accounts ───────────────────────────────────────────────────
  const spPrepaidExpAcct = (form.spStatusData?.spAccounts || []).find(
    (a: { subType: string }) => a.subType === "sp_prepaid_expenses"
  );
  const spHadiIcAcct = (form.spStatusData?.spAccounts || []).find(
    (a: { subType: string }) => a.subType === "sp_hadi_intercompany"
  );

  return {
    spPrepaidExpAcct,
    mutationFn: async () => {
      if (!form.recordChanges.allowed) throw new Error(form.recordChanges.reason ?? "");
      if (!form.locationId && !(linked.correcting && linked.correctionAction === "reverse"))
        throw new Error("Please select a location");
      if (linked.linkedTrade)
        return await submitLinkedOffloadReceipt({
          linkedTrade: linked.linkedTrade,
          canSubmitLinkedReceipt: linked.canSubmitLinkedReceipt,
          correcting: linked.correcting,
          correctionAction: linked.correctionAction,
          receiptId: linked.receiptId,
          offloadDate: form.offloadDate,
          correctionReason: linked.correctionReason,
          confirmedLocalChargeCorrection: linked.confirmedLocalChargeCorrection,
          localChargeEvidence: linked.localChargeEvidence,
          inventoryAccountId: linked.receivingOptions.data?.inventoryAccountId,
          locationId: form.locationId,
          localChargesAllowed: linked.localChargesAllowed,
          duties: form.duties,
          dutiesAccountId: form.dutiesAccountId,
          transportFees: form.transportFees,
          transportAccountId: form.transportAccountId,
          additionalCharges: form.additionalCharges,
          containerNumber,
          receiptKey: linked.receiptKey,
        });

      if (form.isSpCompany) {
        return await submitSpOffload({
          containerId,
          locationId: form.locationId,
          offloadDate: form.offloadDate,
          spDutiesAmount: form.spDutiesAmount,
          spDutiesMethod: form.spDutiesMethod,
          spDutiesAgentId: form.spDutiesAgentId,
          spTransportAmount: form.spTransportAmount,
          spTransportMethod: form.spTransportMethod,
          spTransportAgentId: form.spTransportAgentId,
          spPrepaidExpAcct,
          spHadiIcAcct,
        });
      } else {
        return await submitErpOffload({
          containerId,
          locationId: form.locationId,
          offloadDate: form.offloadDate,
          duties: form.duties,
          dutiesAccountId: form.dutiesAccountId,
          transportFees: form.transportFees,
          transportAccountId: form.transportAccountId,
          additionalCharges: form.additionalCharges,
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
