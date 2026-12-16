// Extracted from ./OffloadDialog.tsx: state, queries and handlers for OffloadDialog.
import { useMutation, useQuery } from "@tanstack/react-query";
import { useEffect, useRef, useState } from "react";
import { apiRequest } from "@/lib/queryClient";
import type { AdditionalCharge } from "./offloadDialogTypes";
import type { OffloadDialogProps } from "./OffloadDialog";
import { useOffloadDialogFormState } from "./useOffloadDialogFormState";
import {
  invalidateOffloadQueries,
  submitErpOffload,
  submitLinkedOffloadReceipt,
  submitSpOffload,
} from "./offloadDialogSubmit";
import { isLinkedLocalChargeCreditAccount } from "@shared/linkedLocalChargeAccounts";
import { API } from "@/lib/api/endpoints";

export function useOffloadDialogModel({
  open,
  onOpenChange,
  containerId,
  containerNumber,
  totalBales,
  linkedTrade: providedTrade,
}: {
  open: OffloadDialogProps["open"];
  onOpenChange: OffloadDialogProps["onOpenChange"];
  containerId: OffloadDialogProps["containerId"];
  containerNumber: OffloadDialogProps["containerNumber"];
  totalBales: OffloadDialogProps["totalBales"];
  linkedTrade?: OffloadDialogProps["linkedTrade"];
}) {
  const offloadDialogFormState = useOffloadDialogFormState(open, containerId);
  const {
    recordChanges,
    setLocation,
    toast,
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
    spStatusData,
    parentAgents,
    containerData,
  } = offloadDialogFormState;

  const linkedTrade = providedTrade ?? containerData?.linkedTrade;
  // A suspended receipt is restored first; only an active receipt can be corrected.
  const correcting = !!(
    linkedTrade?.received &&
    !linkedTrade.received.suspended &&
    linkedTrade.correctionAvailable &&
    linkedTrade.destinationView
  );
  const localChargesAllowed =
    !!linkedTrade?.destinationView &&
    ((linkedTrade.originKind === "excel" && !linkedTrade.received) ||
      (linkedTrade.originKind === "historical-po" && (!linkedTrade.received || correcting)));
  const [correctionAction, setCorrectionAction] = useState<"replace" | "reverse">("replace");
  const [correctionReason, setCorrectionReason] = useState("");
  const [localChargeEvidence, setLocalChargeEvidence] = useState("");
  const [confirmedLocalChargeCorrection, setConfirmedLocalChargeCorrection] = useState(false);
  const receipt = linkedTrade?.received;
  const receiptId = receipt?.id;
  const initialized = useRef<number | null>(null);
  useEffect(() => {
    if (!open) {
      initialized.current = null;
      return;
    }
    if (!correcting || !receipt || initialized.current === receipt.id) return;
    initialized.current = receipt.id;
    setCorrectionAction("replace");
    setCorrectionReason("");
    setLocalChargeEvidence("");
    setConfirmedLocalChargeCorrection(false);
    setLocationId(receipt.locationId);
    const charges = receipt.localCharges ?? [];
    const duties = charges.find((c) => c.kind === "duties"),
      transport = charges.find((c) => c.kind === "transport");
    setDuties(duties?.amount ?? "0");
    setDutiesAccountId(duties ? String(duties.creditAccountId) : "");
    setTransportFees(transport?.amount ?? "0");
    setTransportAccountId(transport ? String(transport.creditAccountId) : "");
    setAdditionalCharges(
      charges
        .filter((c) => c.kind === "additional")
        .map((c, i) => ({
          id: "existing-" + i,
          description: c.description,
          amount: c.amount,
          ledgerAccountId: String(c.creditAccountId),
        }))
    );
  }, [
    open,
    correcting,
    receipt,
    receiptId,
    setLocationId,
    setDuties,
    setDutiesAccountId,
    setTransportFees,
    setTransportAccountId,
    setAdditionalCharges,
  ]);
  const receiptKey = useRef<{ fingerprint: string; key: string } | null>(null);
  useEffect(() => {
    if (open) {
      receiptKey.current = null;
    }
  }, [open, containerId]);
  const optionsUrl = API.intercompanyContainerTrading.lifecycle.path + "/" + linkedTrade?.id + "/receiving-options";
  const receivingOptions = useQuery<{
    tradeId: number;
    destinationCompanyId: number;
    locations: { id: number; name: string }[];
    inventoryAccountId: number | null;
    inventoryAccountStatus: string;
  }>({
    queryKey: [optionsUrl, linkedTrade?.destinationCompanyId],
    enabled: open && !!linkedTrade && (!linkedTrade.received || correcting) && linkedTrade.destinationView,
    queryFn: async () => await (await apiRequest("GET", optionsUrl)).json(),
    retry: false,
  });
  const canSubmitReplacement = !!(
    linkedTrade?.destinationView &&
    (!linkedTrade.received || correcting) &&
    receivingOptions.data?.inventoryAccountStatus === "ready" &&
    receivingOptions.data.inventoryAccountId &&
    receivingOptions.data.tradeId === linkedTrade.id &&
    receivingOptions.data.destinationCompanyId === linkedTrade.destinationCompanyId &&
    receivingOptions.data.locations.some((l) => l.id === locationId)
  );
  const canSubmitLinkedReceipt =
    !linkedTrade ||
    (correcting
      ? correctionReason.trim().length >= 3 &&
        confirmedLocalChargeCorrection &&
        localChargeEvidence.trim().length >= 8 &&
        (correctionAction === "reverse" || canSubmitReplacement)
      : canSubmitReplacement);

  // A linked receipt's local charge credits the account that paid it (cash,
  // bank, agent Loans, payable); expense/purchase ledgers are refused server-side.
  const chargeAccounts = linkedTrade
    ? ledgerAccounts.filter((a) => isLinkedLocalChargeCreditAccount(a, [receivingOptions.data?.inventoryAccountId]))
    : ledgerAccounts;
  // ── Derived SP accounts ───────────────────────────────────────────────────
  const spPrepaidExpAcct = (spStatusData?.spAccounts || []).find(
    (a: { subType: string }) => a.subType === "sp_prepaid_expenses"
  );
  const spHadiIcAcct = (spStatusData?.spAccounts || []).find(
    (a: { subType: string }) => a.subType === "sp_hadi_intercompany"
  );

  // ── Charge calculations ───────────────────────────────────────────────────
  let poChargesTotal = 0;
  if (containerData?.charges && Array.isArray(containerData.charges)) {
    containerData.charges.forEach((charge) => {
      const amount = parseFloat(String(charge.amount ?? "0"));
      if (amount > 0) poChargesTotal += amount;
    });
  }

  if (linkedTrade && containerData?.container?.chargesTotal != null)
    poChargesTotal = Number(containerData.container.chargesTotal);

  const erpManualCharges =
    parseFloat(duties || "0") +
    parseFloat(transportFees || "0") +
    additionalCharges.reduce((sum, charge) => sum + parseFloat(String(charge.amount ?? "0")), 0);

  const spManualCharges = parseFloat(spDutiesAmount || "0") + parseFloat(spTransportAmount || "0");

  const manualCharges = isSpCompany ? spManualCharges : erpManualCharges;
  const totalCharges = manualCharges + poChargesTotal;
  const additionalCostPerBale = totalBales > 0 ? totalCharges / totalBales : 0;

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
  const offloadMutation = useMutation({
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
    poChargesTotal,
    manualCharges,
    totalCharges,
    additionalCostPerBale,
    handleAddCharge,
    handleRemoveCharge,
    handleUpdateCharge,
    offloadMutation,
    handleSubmit,
  };
}

export type OffloadDialogModel = ReturnType<typeof useOffloadDialogModel>;
