import { useLocation } from "wouter";
import { useToast } from "@/hooks/use-toast";
import { API } from "@/lib/api/endpoints";
import { OFFLINE_MODE_ENABLED } from "@/lib/featureFlags";
import { isKnownOffline } from "@/lib/offline/connectivityState";
import { useOffloadReviewDraft } from "./useOffloadReviewDraft";
import { useConnectivity } from "@/contexts/ConnectivityContext";
import { captureOfflineWriteForSignedInUser } from "@/lib/offline/browserCapture";
import { hasRolePermission } from "@shared/accessControlV2RolePermissions";
import { captureCompanyReadSnapshot } from "@/lib/companyCacheScope";
import { queryClient } from "@/lib/queryClient";
import type { OffloadDialogProps } from "./OffloadDialog";
import type { useOffloadDialogFormState } from "./useOffloadDialogFormState";
import {
  invalidateOffloadQueries,
  submitErpOffload,
  submitLinkedOffloadReceipt,
  submitSpOffload,
} from "./offloadDialogSubmit";

import type { useLinkedOffloadCorrection } from "./useLinkedOffloadCorrection";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { offloadCatalog, offloadText } from "@/i18n/catalog/offload";
import { useSaveAction } from "@/hooks/use-save-action";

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
        throw new Error(offloadText("offload.pleaseSelectALocation"));
      if (linked.linkedTrade)
        return await submitLinkedOffloadReceipt({
          linkedTrade: linked.linkedTrade,
          canSubmitLinkedReceipt: linked.canSubmitLinkedReceipt,
          correcting: linked.correcting,
          correctionAction: linked.correctionAction,
          receiptId: linked.receiptId,
          offloadDate: form.offloadDate,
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
type SignedInUser = { role?: string; currentRole?: string } | undefined;
type OffloadDraft = Pick<
  OffloadForm,
  | "locationId"
  | "offloadDate"
  | "duties"
  | "dutiesAccountId"
  | "transportFees"
  | "transportAccountId"
  | "additionalCharges"
>;

function canQueueContainerOffload(
  form: OffloadForm,
  linked: ReturnType<typeof useLinkedOffloadCorrection>,
  containerId: number,
  user: SignedInUser
) {
  const { containerData, recordChanges, isSpCompany } = form;
  const receivingFingerprint = containerData?.offlineReceivingFingerprint;
  return Boolean(
    OFFLINE_MODE_ENABLED &&
    recordChanges.allowed &&
    !isSpCompany &&
    !linked.linkedTrade &&
    containerData?.container?.id === containerId &&
    containerData.container.status === "OTW" &&
    containerData.container.companyId === captureCompanyReadSnapshot().companyId &&
    receivingFingerprint &&
    /^[a-f0-9]{64}$/.test(receivingFingerprint) &&
    hasRolePermission(user?.currentRole ?? user?.role, "system.admin")
  );
}

function restoreOffloadDraft(form: OffloadForm, draft: OffloadDraft) {
  form.setLocationId(draft.locationId);
  form.setOffloadDate(draft.offloadDate);
  form.setDuties(draft.duties);
  form.setDutiesAccountId(draft.dutiesAccountId);
  form.setTransportFees(draft.transportFees);
  form.setTransportAccountId(draft.transportAccountId);
  form.setAdditionalCharges(draft.additionalCharges);
}

function queuedOffloadPayload(
  form: OffloadForm,
  containerId: number,
  locationId: number,
  receivingFingerprint: string
) {
  const { offloadDate, duties, dutiesAccountId, transportFees, transportAccountId, additionalCharges } = form;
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

/** What offloading a container again did to the POS sales its reversal had made optional. */
function restoredSalesText(reply: unknown): string {
  const restored = (reply as { restoredSales?: { restored?: number; stillOptional?: number } } | null)?.restoredSales;
  const sentences: string[] = [];
  if (Number(restored?.restored) > 0)
    sentences.push(offloadText("offload.heldSalesPostedAgain", { count: Number(restored?.restored) }));
  if (Number(restored?.stillOptional) > 0)
    sentences.push(offloadText("offload.heldSalesStillOptional", { count: Number(restored?.stillOptional) }));
  return sentences.join(" ");
}

function offloadSuccessToast(correcting: boolean, correctionAction: string, containerNumber: string, reply: unknown) {
  if (correcting)
    return {
      title: offloadText("offload.linkedOffloadCorrected"),
      description:
        correctionAction === "reverse"
          ? offloadText("offload.originalReceiptCompensatedCont")
          : offloadText("offload.originalReceiptCompensatedAnd"),
    };
  return {
    title: offloadText("offload.containerOffloadedSuccessfully"),
    description: restoredSalesText(reply) || offloadText("offload.containerHasBeenOffloaded", { containerNumber }),
  };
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
  const { t } = useModuleTranslation(offloadCatalog);
  const { recordChanges } = form;
  const [, setLocation] = useLocation();
  const { toast } = useToast();
  const { correcting, correctionAction, canSubmitLinkedReceipt } = linked;
  const { spPrepaidExpAcct, mutationFn } = prepareOffloadSubmission(containerId, containerNumber, form, linked);
  const { containerData, isSpCompany, locationId, offloadDate, duties, dutiesAccountId } = form;
  const { transportFees, transportAccountId, additionalCharges } = form;
  const { linkedTrade } = linked;
  const { isOnline } = useConnectivity();
  const offline = OFFLINE_MODE_ENABLED && !isOnline;
  const user = queryClient.getQueryData<{ role?: string; currentRole?: string }>([API.auth.me.path]);
  const receivingFingerprint = containerData?.offlineReceivingFingerprint;
  const canQueueOffload = canQueueContainerOffload(form, linked, containerId, user);
  const reviewDraft = useOffloadReviewDraft({
    open,
    containerId,
    eligible:
      recordChanges.allowed &&
      !isSpCompany &&
      !linkedTrade &&
      containerData?.container?.id === containerId &&
      containerData?.container?.status === "OTW",
    values: { locationId, offloadDate, duties, dutiesAccountId, transportFees, transportAccountId, additionalCharges },
    restore: (draft) => restoreOffloadDraft(form, draft),
    toast,
  });

  const offloadMutation = useSaveAction({
    networkMode: OFFLINE_MODE_ENABLED ? "always" : "online",
    mutationFn: async () => {
      if (!recordChanges.allowed) throw new Error(recordChanges.reason ?? "");
      if (OFFLINE_MODE_ENABLED && isKnownOffline()) {
        if (!canQueueOffload || !locationId || !receivingFingerprint)
          throw new Error(offloadText("offload.thisReceiptNeedsLive"));
        return captureOfflineWriteForSignedInUser(
          user,
          "POST",
          API.offlineQueue.containerOffload.path,
          queuedOffloadPayload(form, containerId, locationId, receivingFingerprint)
        );
      }
      await reviewDraft.assertLiveReceiving();
      return mutationFn();
    },
    success: (reply) => offloadSuccessToast(correcting, correctionAction, containerNumber, reply),
    onSaved: () => {
      void reviewDraft.clearAfterPosting();
      invalidateOffloadQueries(containerId);
      onOpenChange(false);
      setLocation("/containers");
    },
    errorTitle: t("offload.offloadFailed"),
    onFailed: (error) => {
      if (error.name !== "OfflineQueued") return;
      void reviewDraft.clearAfterPosting();
      onOpenChange(false);
    },
  });

  const handleSubmit = async () => {
    if (!recordChanges.allowed) return;
    if (!canSubmitLinkedReceipt || reviewDraft.busy) return;
    if (OFFLINE_MODE_ENABLED && isKnownOffline() && !canQueueOffload) {
      toast({ title: t("offload.notPosted"), description: t("offload.useSaveOfflineDraft"), variant: "destructive" });
      return;
    }

    await offloadMutation.mutateAsync();
  };
  return { reviewDraft, offline, canQueueOffload, handleSubmit, offloadMutation, spPrepaidExpAcct };
}
