// Extracted from ./useOffloadFormState.ts
import { useEffect, useMemo, useRef, useState } from "react";
import { containerChargeRate, loadChargeRate } from "./useChargeRate";
import { computeEstimatedAvgCostKg, computePartialReceiptInfo, computeReceiptValue } from "./offloadFormCalculations";
import type { AdditionalCharge, MixBatchAllocation, OffloadContainer, OffloadFormFields } from "./offloadDialogTypes";

import { toIsoLocalDate } from "@/lib/format/dates";
export function useOffloadFormFields(open: boolean, availableContainers: OffloadContainer[]) {
  // Idempotency key is generated lazily on first submit and reused on retries.
  // Reset when the dialog closes or when the user selects a different container.
  const idempotencyKeyRef = useRef<string | null>(null);
  useEffect(() => {
    if (!open) idempotencyKeyRef.current = null;
  }, [open]);

  const [offloadDate, setOffloadDate] = useState<string>(toIsoLocalDate(new Date()));
  const [offloadDestination] = useState("");
  const [selectedContainerId, setSelectedContainerId] = useState("");
  const [actualReceivedKg, setActualReceivedKg] = useState("");
  const [costPerKg, setCostPerKg] = useState("");
  const [currencyCode, setCurrencyCode] = useState("USD");
  const [fxRateToUsd, setFxRateToUsd] = useState("1");
  const [freight, setFreight] = useState("");
  const [freightAccountId, setFreightAccountId] = useState("");
  const [freightCurrencyCode, setFreightCurrencyCode] = useState("USD");
  const [freightFxRate, setFreightFxRate] = useState("1");
  const [freightFxRateLoading, setFreightFxRateLoading] = useState(false);
  const [freightFxRateManual, setFreightFxRateManual] = useState(false);
  const [freightFromContainer, setFreightFromContainer] = useState(false);
  const [otherCharges, setOtherCharges] = useState("");
  const [otherChargesAccountId, setOtherChargesAccountId] = useState("");
  const [otherChargesCurrencyCode, setOtherChargesCurrencyCode] = useState("USD");
  const [otherChargesFxRate, setOtherChargesFxRate] = useState("1");
  const [otherChargesFxRateLoading, setOtherChargesFxRateLoading] = useState(false);
  const [otherChargesFxRateManual, setOtherChargesFxRateManual] = useState(false);
  const [otherChargesFromContainer, setOtherChargesFromContainer] = useState(false);
  const [commissionFromContainer, setCommissionFromContainer] = useState(false);
  const [containerCommissionCcy, setContainerCommissionCcy] = useState("USD");
  const [commissionPersonName, setCommissionPersonName] = useState("");
  const [commissionType, setCommissionType] = useState<"PER_KG" | "FIXED">("PER_KG");
  const [commissionRate, setCommissionRate] = useState("");
  const [commissionLedgerAccountId] = useState("");
  const [commissionFxRate, setCommissionFxRate] = useState("1");
  const [commissionFxRateLoading, setCommissionFxRateLoading] = useState(false);
  const [commissionFxEffectiveDate, setCommissionFxEffectiveDate] = useState<string | null>(null);
  const [dutyAmount, setDutyAmount] = useState("");
  const [dutyAccountId, setDutyAccountId] = useState("");
  const [dutyPending, setDutyPending] = useState(false);
  const [dutyNotes] = useState("");
  const [additionalCharges, setAdditionalCharges] = useState<AdditionalCharge[]>([]);
  const [mixBatchAllocations] = useState<MixBatchAllocation[]>([]);

  // ── Additional charge helpers ──────────────────────────────────────────────
  const handleAddAdditionalCharge = () => {
    setAdditionalCharges((prev) => [
      ...prev,
      {
        id: Date.now().toString(),
        description: "",
        amount: "",
        currencyCode: "USD",
        fxRate: "1",
        fxRateLoading: false,
        fxRateManual: false,
        ledgerAccountId: "",
      },
    ]);
  };

  const handleRemoveAdditionalCharge = (id: string) => {
    setAdditionalCharges((prev) => prev.filter((c) => c.id !== id));
  };

  const handleUpdateAdditionalCharge = (id: string, field: string, value: string) => {
    if (field === "currencyCode") {
      const patch = (rate: Pick<AdditionalCharge, "fxRate" | "fxRateLoading" | "fxRateManual">) =>
        setAdditionalCharges((prev) =>
          prev.map((c) =>
            c.id === id && (rate.fxRateLoading || c.currencyCode === value) ? { ...c, currencyCode: value, ...rate } : c
          )
        );
      if (value === "USD") {
        setAdditionalCharges((prev) =>
          prev.map((c) =>
            c.id === id ? { ...c, currencyCode: "USD", fxRate: "1", fxRateLoading: false, fxRateManual: false } : c
          )
        );
        return;
      }
      patch({ fxRate: "", fxRateLoading: true, fxRateManual: false });
      void loadChargeRate(value, containerChargeRate(value, currencyCode, fxRateToUsd)).then((fxRate) =>
        patch({ fxRate, fxRateLoading: false, fxRateManual: !fxRate })
      );
      return;
    }
    setAdditionalCharges((prev) => prev.map((c) => (c.id === id ? { ...c, [field]: value } : c)));
  };

  const selectedContainer = useMemo(() => {
    return availableContainers.find((c) => c.id.toString() === selectedContainerId);
  }, [availableContainers, selectedContainerId]);

  /** True when the selected container already has a partial receipt — charges are locked. */
  const isSubsequentReceipt = selectedContainer?.status === "PARTIALLY_RECEIVED";

  /** Breakdown info for PARTIALLY_RECEIVED containers. */
  const partialReceiptInfo = useMemo(() => {
    if (!isSubsequentReceipt || !selectedContainer) return null;
    return computePartialReceiptInfo(selectedContainer);
  }, [isSubsequentReceipt, selectedContainer]);

  /** Live receipt value for subsequent receipts — receivingNow × fixedCostPerKgUsd (USD). */
  const receiptValue = useMemo(() => {
    if (!isSubsequentReceipt || !selectedContainer) return null;
    return computeReceiptValue(selectedContainer, actualReceivedKg);
  }, [isSubsequentReceipt, selectedContainer, actualReceivedKg]);

  const fields: OffloadFormFields = {
    offloadDate,
    offloadDestination,
    selectedContainerId,
    actualReceivedKg,
    costPerKg,
    currencyCode,
    fxRateToUsd,
    freight,
    freightAccountId,
    freightCurrencyCode,
    freightFxRate,
    freightFxRateLoading,
    freightFxRateManual,
    freightFromContainer,
    otherCharges,
    otherChargesAccountId,
    otherChargesCurrencyCode,
    otherChargesFxRate,
    otherChargesFxRateLoading,
    otherChargesFxRateManual,
    otherChargesFromContainer,
    commissionFromContainer,
    containerCommissionCcy,
    commissionPersonName,
    commissionType,
    commissionRate,
    commissionLedgerAccountId,
    commissionFxRate,
    commissionFxRateLoading,
    commissionFxEffectiveDate,
    dutyAmount,
    dutyAccountId,
    dutyPending,
    dutyNotes,
    additionalCharges,
    mixBatchAllocations,
  };

  /** Fixed total container value divided by the actual received weight. */
  const estimatedAvgCostKg = useMemo(
    () =>
      computeEstimatedAvgCostKg({
        actualReceivedKg,
        selectedContainerId,
        selectedContainer: selectedContainer ?? null,
        costPerKg,
        fxRateToUsd,
        freight,
        freightCurrencyCode,
        freightFxRate,
        otherCharges,
        otherChargesCurrencyCode,
        otherChargesFxRate,
        commissionPersonName,
        commissionRate,
        commissionFxRate,
        commissionType,
        additionalCharges,
        dutyAmount,
        dutyPending,
      }),
    [
      actualReceivedKg,
      selectedContainer,
      selectedContainerId,
      costPerKg,
      fxRateToUsd,
      freight,
      freightCurrencyCode,
      freightFxRate,
      otherCharges,
      otherChargesCurrencyCode,
      otherChargesFxRate,
      commissionPersonName,
      commissionRate,
      commissionFxRate,
      commissionType,
      additionalCharges,
      dutyAmount,
      dutyPending,
    ]
  );
  return {
    idempotencyKeyRef,
    setOffloadDate,
    setSelectedContainerId,
    setActualReceivedKg,
    setCostPerKg,
    currencyCode,
    setCurrencyCode,
    fxRateToUsd,
    setFxRateToUsd,
    setFreight,
    setFreightAccountId,
    freightCurrencyCode,
    setFreightCurrencyCode,
    setFreightFxRate,
    setFreightFxRateLoading,
    setFreightFxRateManual,
    freightFromContainer,
    setFreightFromContainer,
    setOtherCharges,
    setOtherChargesAccountId,
    otherChargesCurrencyCode,
    setOtherChargesCurrencyCode,
    setOtherChargesFxRate,
    setOtherChargesFxRateLoading,
    setOtherChargesFxRateManual,
    otherChargesFromContainer,
    setOtherChargesFromContainer,
    setCommissionFromContainer,
    containerCommissionCcy,
    setContainerCommissionCcy,
    setCommissionPersonName,
    setCommissionType,
    setCommissionRate,
    setCommissionFxRate,
    setCommissionFxRateLoading,
    setCommissionFxEffectiveDate,
    setDutyAmount,
    setDutyAccountId,
    setDutyPending,
    setAdditionalCharges,
    handleAddAdditionalCharge,
    handleRemoveAdditionalCharge,
    handleUpdateAdditionalCharge,
    selectedContainer,
    isSubsequentReceipt,
    partialReceiptInfo,
    receiptValue,
    fields,
    estimatedAvgCostKg,
  };
}
