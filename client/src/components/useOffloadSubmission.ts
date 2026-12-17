import { API } from "@/lib/api/endpoints";
import { OFFLINE_MODE_ENABLED } from "@/lib/featureFlags";
import { isKnownOffline } from "@/lib/offline/connectivityState";
import { useOffloadReviewDraft } from "./useOffloadReviewDraft";
import { useConnectivity } from "@/contexts/ConnectivityContext";
import { captureOfflineWriteForSignedInUser } from "@/lib/offline/browserCapture";
import { hasRolePermission } from "@shared/accessControlV2RolePermissions";
import { captureCompanyReadSnapshot } from "@/lib/companyCacheScope";
import { queryClient } from "@/lib/queryClient";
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
import { offlineApi } from "@/lib/api/offlineEndpoints";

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
type OffloadForm = ReturnType<typeof useOffloadDialogFormState>;

/** What the offline receiving queue records for one container offload. */
function offlineOffloadInput(containerId: number, form: OffloadForm, receivingFingerprint: string) {
  const { locationId, offloadDate, duties, dutiesAccountId, transportFees, transportAccountId, additionalCharges } =
    form;
  return {
    containerId,
    locationId,
    offloadDate,
    receivingFingerprint,
    duties: duties.trim() || "0",
    dutiesAccountId: Number(duties) > 0 ? Number(dutiesAccountId) : null,
    transportFees: transportFees.trim() || "0",
    transportAccountId: Number(transportFees) > 0 ? Number(transportAccountId) : null,
    additionalCharges: additionalCharges
      .filter((c) => c.amount.trim() !== "" && Number(c.amount) !== 0)
      .map((c) => ({
        description: c.description,
        amount: c.amount.trim(),
        ledgerAccountId: Number(c.ledgerAccountId),
      })),
  };
}

/** The offline review draft of this offload form, offered only for an eligible OTW container. */
function useOffloadSubmissionDraft(
  open: boolean,
  containerId: number,
  form: OffloadForm,
  linkedTrade: ReturnType<typeof useLinkedOffloadCorrection>["linkedTrade"]
) {
  const { containerData, locationId, offloadDate, duties, dutiesAccountId, transportFees, transportAccountId } = form;
  return useOffloadReviewDraft({
    open,
    containerId,
    eligible:
      form.recordChanges.allowed &&
      !form.isSpCompany &&
      !linkedTrade &&
      containerData?.container?.id === containerId &&
      containerData?.container?.status === "OTW",
    values: {
      locationId,
      offloadDate,
      duties,
      dutiesAccountId,
      transportFees,
      transportAccountId,
      additionalCharges: form.additionalCharges,
    },
    restore: (draft) => {
      form.setLocationId(draft.locationId);
      form.setOffloadDate(draft.offloadDate);
      form.setDuties(draft.duties);
      form.setDutiesAccountId(draft.dutiesAccountId);
      form.setTransportFees(draft.transportFees);
      form.setTransportAccountId(draft.transportAccountId);
      form.setAdditionalCharges(draft.additionalCharges);
    },
    toast: form.toast,
  });
}

export function useOffloadSubmission(
  {
    containerId,
    containerNumber,
    onOpenChange,
    open,
  }: Pick<OffloadDialogProps, "containerId" | "containerNumber" | "onOpenChange" | "open">,
  form: ReturnType<typeof useOffloadDialogFormState>,
  linked: ReturnType<typeof useLinkedOffloadCorrection>
) {
  const { recordChanges, setLocation, toast } = form;
  const { correcting, correctionAction, canSubmitLinkedReceipt } = linked;
  const { spPrepaidExpAcct, mutationFn } = prepareOffloadSubmission(containerId, containerNumber, form, linked);
  const { containerData, isSpCompany, locationId } = form;
  const { linkedTrade } = linked;
  const { isOnline } = useConnectivity();
  const offline = OFFLINE_MODE_ENABLED && !isOnline;
  const user = queryClient.getQueryData<{ role?: string; currentRole?: string }>([API.auth.me.path]);
  const receivingFingerprint = containerData?.offlineReceivingFingerprint;
  const canQueueOffload = Boolean(
    OFFLINE_MODE_ENABLED &&
    recordChanges.allowed &&
    !isSpCompany &&
    !linkedTrade &&
    containerData?.container?.id === containerId &&
    containerData.container.status === "OTW" &&
    containerData.container.companyId === captureCompanyReadSnapshot().companyId &&
    receivingFingerprint &&
    /^[a-f0-9]{64}$/.test(receivingFingerprint) &&
    hasRolePermission(user?.currentRole ?? user?.role, "system.admin")
  );
  const reviewDraft = useOffloadSubmissionDraft(open, containerId, form, linkedTrade);

  const offloadMutation = useMutation({
    networkMode: OFFLINE_MODE_ENABLED ? "always" : "online",
    mutationFn: async () => {
      if (!recordChanges.allowed) throw new Error(recordChanges.reason ?? "");
      if (OFFLINE_MODE_ENABLED && isKnownOffline()) {
        if (!canQueueOffload || !locationId || !receivingFingerprint)
          throw new Error("This receipt needs live verification. Save a draft instead.");
        return captureOfflineWriteForSignedInUser(
          user,
          "POST",
          offlineApi.queueContainerOffload,
          offlineOffloadInput(containerId, form, receivingFingerprint)
        );
      }
      await reviewDraft.assertLiveReceiving();
      return mutationFn();
    },
    onSuccess: () => {
      void reviewDraft.clearAfterPosting();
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
      if (error.name === "OfflineQueued") {
        void reviewDraft.clearAfterPosting();
        onOpenChange(false);
        return;
      }
      if ((error as { _handledGlobally?: boolean })?._handledGlobally) return;
      toast({ title: "Offload failed", description: error.message, variant: "destructive" });
    },
  });

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!recordChanges.allowed) return;
    if (!canSubmitLinkedReceipt || reviewDraft.busy) return;
    if (OFFLINE_MODE_ENABLED && isKnownOffline() && !canQueueOffload) {
      toast({
        title: "Not posted",
        description: "Use Save offline draft and reconnect to post the receipt.",
        variant: "destructive",
      });
      return;
    }

    offloadMutation.mutate();
  };
  return { reviewDraft, offline, canQueueOffload, handleSubmit, offloadMutation, spPrepaidExpAcct };
}
