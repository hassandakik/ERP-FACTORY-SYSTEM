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
  const {
    recordChanges,
    isSpCompany,
    locationId,
    setLocationId,
    offloadDate,
    setOffloadDate,
    duties,
    setDuties,
    dutiesAccountId,
    setDutiesAccountId,
    transportFees,
    setTransportFees,
    transportAccountId,
    setTransportAccountId,
    additionalCharges,
    setAdditionalCharges,
    spDutiesAmount,
    setSpDutiesAmount,
    spDutiesMethod,
    setSpDutiesMethod,
    spDutiesAgentId,
    setSpDutiesAgentId,
    spTransportAmount,
    setSpTransportAmount,
    spTransportMethod,
    setSpTransportMethod,
    spTransportAgentId,
    setSpTransportAgentId,
    locations,
    ledgerAccounts,
    parentAgents,
  } = offloadDialogFormState;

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
  const { handleSubmit, offloadMutation, spPrepaidExpAcct, reviewDraft, offline, canQueueOffload } = useOffloadSubmission(
    { containerId, containerNumber, onOpenChange, open },
    offloadDialogFormState,
    linked
  );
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
    linkedTrade, correcting, correctionAction, setCorrectionAction, correctionReason, setCorrectionReason, localChargeEvidence, setLocalChargeEvidence, confirmedLocalChargeCorrection, setConfirmedLocalChargeCorrection, localChargesAllowed, receivingOptions, canSubmitLinkedReceipt,
    reviewDraft, offline, canQueueOffload, recordChanges,
    isSpCompany,
    locationId,
    setLocationId,
    offloadDate,
    setOffloadDate,
    duties,
    setDuties,
    dutiesAccountId,
    setDutiesAccountId,
    transportFees,
    setTransportFees,
    transportAccountId,
    setTransportAccountId,
    additionalCharges,
    spDutiesAmount,
    setSpDutiesAmount,
    spDutiesMethod,
    setSpDutiesMethod,
    spDutiesAgentId,
    setSpDutiesAgentId,
    spTransportAmount,
    setSpTransportAmount,
    spTransportMethod,
    setSpTransportMethod,
    spTransportAgentId,
    setSpTransportAgentId,
    locations,
    ledgerAccounts,
    chargeAccounts,
    parentAgents,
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
