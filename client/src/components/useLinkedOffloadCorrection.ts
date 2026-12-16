import { useQuery } from "@tanstack/react-query";
import { useEffect, useRef, useState } from "react";
import { apiRequest } from "@/lib/queryClient";
import type { OffloadDialogProps } from "./OffloadDialog";
import type { useOffloadDialogFormState } from "./useOffloadDialogFormState";
import { isLinkedLocalChargeCreditAccount } from "@shared/linkedLocalChargeAccounts";
import { API } from "@/lib/api/endpoints";

type Trade = OffloadDialogProps["linkedTrade"];
function correctionPolicy(linkedTrade: Trade) {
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
  return { correcting, localChargesAllowed };
}
function useReplacementOptions(open: boolean, linkedTrade: Trade, correcting: boolean, locationId: number | null) {
  const optionsUrl = API.intercompanyContainerTrading.lifecycle.path + "/" + linkedTrade?.id + "/receiving-options";
  const receivingOptions = useQuery<{
    tradeId: number;
    destinationCompanyId: number;
    locations: { id: number; name: string }[];
    inventoryAccountId: number | null;
    inventoryAccountStatus: string;
  }>({
    queryKey: [optionsUrl, linkedTrade?.destinationCompanyId],
    enabled: open && needsOptions(linkedTrade, correcting),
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
  return { receivingOptions, canSubmitReplacement };
}
export function useLinkedOffloadCorrection(
  open: boolean,
  containerId: OffloadDialogProps["containerId"],
  providedTrade: OffloadDialogProps["linkedTrade"],
  form: ReturnType<typeof useOffloadDialogFormState>
) {
  const { containerData, ledgerAccounts, locationId } = form;
  const linkedTrade = providedTrade ?? containerData?.linkedTrade;
  const { correcting, localChargesAllowed } = correctionPolicy(linkedTrade);
  const {
    correctionAction,
    setCorrectionAction,
    correctionReason,
    setCorrectionReason,
    localChargeEvidence,
    setLocalChargeEvidence,
    confirmedLocalChargeCorrection,
    setConfirmedLocalChargeCorrection,
    receiptId,
  } = useReceiptDefaults(open, linkedTrade, correcting, form);
  const receiptKey = useRef<{ fingerprint: string; key: string } | null>(null);
  useEffect(() => {
    if (open) {
      receiptKey.current = null;
    }
  }, [open, containerId]);
  const { receivingOptions, canSubmitReplacement } = useReplacementOptions(open, linkedTrade, correcting, locationId);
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

  return {
    receiptId,
    receiptKey,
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
  };
}
function useReceiptDefaults(
  open: boolean,
  linkedTrade: Trade,
  correcting: boolean,
  form: ReturnType<typeof useOffloadDialogFormState>
) {
  const {
    setLocationId,
    setDuties,
    setDutiesAccountId,
    setTransportFees,
    setTransportAccountId,
    setAdditionalCharges,
  } = form;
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
  return {
    correctionAction,
    setCorrectionAction,
    correctionReason,
    setCorrectionReason,
    localChargeEvidence,
    setLocalChargeEvidence,
    confirmedLocalChargeCorrection,
    setConfirmedLocalChargeCorrection,
    receiptId,
  };
}
function needsOptions(trade: Trade, correcting: boolean) {
  return !!trade && (!trade.received || correcting) && trade.destinationView;
}
