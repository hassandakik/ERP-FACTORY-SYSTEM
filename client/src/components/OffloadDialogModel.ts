// Extracted from ./OffloadDialog.tsx
import type { AdditionalCharge } from "./offloadDialogTypes";
import type { OffloadDialogProps } from "./OffloadDialog";
import { useOffloadDialogFormState } from "./useOffloadDialogFormState";
import { offloadChargeSummary } from "./offloadChargeSummary";
import { useLinkedOffloadCorrection } from "./useLinkedOffloadCorrection";
import { useOffloadSubmission } from "./useOffloadSubmission";

export function useOffloadDialogModel({
  open,
  onOpenChange,
  containerId,
  containerNumber,
  totalBales,
  linkedTrade: providedTrade,
}: OffloadDialogProps) {
  const offloadDialogFormState = useOffloadDialogFormState(open, containerId);
  const { additionalCharges, setAdditionalCharges } = offloadDialogFormState;

  const linked = useLinkedOffloadCorrection(open, containerId, providedTrade, offloadDialogFormState);
  const {
    chargeAccounts,
    linkedTrade,
    correcting,
    correctionAction,
    setCorrectionAction,
    correctionReason,
    setCorrectionReason,
    localChargeEvidence,
    setLocalChargeEvidence,
    confirmedLocalChargeCorrection,
    setConfirmedLocalChargeCorrection,
    localChargesAllowed,
    receivingOptions,
    canSubmitLinkedReceipt,
  } = linked;
  const { handleSubmit, offloadMutation, spPrepaidExpAcct, reviewDraft, offline, canQueueOffload } =
    useOffloadSubmission({ containerId, containerNumber, onOpenChange, open }, offloadDialogFormState, linked);
  const summary = offloadChargeSummary(offloadDialogFormState, !!linkedTrade, totalBales);
  // ── ERP handlers ──────────────────────────────────────────────────────────
  const handleAddCharge = () => {
    setAdditionalCharges([
      ...additionalCharges,
      { id: Date.now().toString(), description: "", amount: "0", ledgerAccountId: "" },
    ]);
  };

  const handleRemoveCharge = (id: string) => {
    setAdditionalCharges(additionalCharges.filter((c) => c.id !== id));
  };

  const handleUpdateCharge = (id: string, field: keyof AdditionalCharge, value: string) => {
    setAdditionalCharges(additionalCharges.map((c) => (c.id === id ? { ...c, [field]: value } : c)));
  };

  // ── Mutation ──────────────────────────────────────────────────────────────
  return {
    linkedTrade,
    correcting,
    correctionAction,
    setCorrectionAction,
    correctionReason,
    setCorrectionReason,
    localChargeEvidence,
    setLocalChargeEvidence,
    confirmedLocalChargeCorrection,
    setConfirmedLocalChargeCorrection,
    localChargesAllowed,
    receivingOptions,
    canSubmitLinkedReceipt,
    offlineDelivery: { reviewDraft, offline, canQueueOffload },
    ...offloadFormFields(offloadDialogFormState),
    chargeAccounts,
    spPrepaidExpAcct,
    ...summary,
    handleAddCharge,
    handleRemoveCharge,
    handleUpdateCharge,
    offloadMutation,
    handleSubmit,
  };
}

export type OffloadDialogModel = ReturnType<typeof useOffloadDialogModel>;

function offloadFormFields(form: ReturnType<typeof useOffloadDialogFormState>) {
  return {
    recordChanges: form.recordChanges,
    isSpCompany: form.isSpCompany,
    locationId: form.locationId,
    setLocationId: form.setLocationId,
    offloadDate: form.offloadDate,
    setOffloadDate: form.setOffloadDate,
    duties: form.duties,
    setDuties: form.setDuties,
    dutiesAccountId: form.dutiesAccountId,
    setDutiesAccountId: form.setDutiesAccountId,
    transportFees: form.transportFees,
    setTransportFees: form.setTransportFees,
    transportAccountId: form.transportAccountId,
    setTransportAccountId: form.setTransportAccountId,
    additionalCharges: form.additionalCharges,
    spDutiesAmount: form.spDutiesAmount,
    setSpDutiesAmount: form.setSpDutiesAmount,
    spDutiesMethod: form.spDutiesMethod,
    setSpDutiesMethod: form.setSpDutiesMethod,
    spDutiesAgentId: form.spDutiesAgentId,
    setSpDutiesAgentId: form.setSpDutiesAgentId,
    spTransportAmount: form.spTransportAmount,
    setSpTransportAmount: form.setSpTransportAmount,
    spTransportMethod: form.spTransportMethod,
    setSpTransportMethod: form.setSpTransportMethod,
    spTransportAgentId: form.spTransportAgentId,
    setSpTransportAgentId: form.setSpTransportAgentId,
    locations: form.locations,
    ledgerAccounts: form.ledgerAccounts,
    parentAgents: form.parentAgents,
  };
}
