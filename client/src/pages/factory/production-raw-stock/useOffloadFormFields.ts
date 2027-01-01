// Extracted from ./useOffloadFormState.ts
import { useEffect, useMemo, useRef, useState } from "react";
import type { UseFormReturn } from "react-hook-form";
import { z } from "zod";
import { useFormDialogForm, useFormDialogValue } from "@/components/form-dialog/useFormDialogForm";
import { useAdditionalCharges } from "./useAdditionalCharges";
import { computeEstimatedAvgCostKg, computePartialReceiptInfo, computeReceiptValue } from "./offloadFormCalculations";
import type { AdditionalCharge, OffloadContainer, OffloadFormFields } from "./offloadDialogTypes";

import { toIsoLocalDate } from "@/lib/format/dates";

const offloadSchema = z.object({
  offloadDate: z.string(),
  offloadDestination: z.string(),
  selectedContainerId: z.string(),
  actualReceivedKg: z.string(),
  costPerKg: z.string(),
  currencyCode: z.string(),
  fxRateToUsd: z.string(),
  freight: z.string(),
  freightAccountId: z.string(),
  freightCurrencyCode: z.string(),
  freightFxRate: z.string(),
  freightFromContainer: z.boolean(),
  otherCharges: z.string(),
  otherChargesAccountId: z.string(),
  otherChargesCurrencyCode: z.string(),
  otherChargesFxRate: z.string(),
  otherChargesFromContainer: z.boolean(),
  commissionFromContainer: z.boolean(),
  containerCommissionCcy: z.string(),
  commissionPersonName: z.string(),
  commissionType: z.enum(["PER_KG", "FIXED"]),
  commissionRate: z.string(),
  commissionLedgerAccountId: z.string(),
  commissionFxRate: z.string(),
  dutyAmount: z.string(),
  dutyAccountId: z.string(),
  dutyPending: z.boolean(),
  dutyNotes: z.string(),
  additionalCharges: z.custom<AdditionalCharge[]>(),
});
export type OffloadFormValues = z.infer<typeof offloadSchema>;

export const emptyOffload = (): OffloadFormValues => ({
  offloadDate: toIsoLocalDate(new Date()),
  offloadDestination: "",
  selectedContainerId: "",
  actualReceivedKg: "",
  costPerKg: "",
  currencyCode: "USD",
  fxRateToUsd: "1",
  freight: "",
  freightAccountId: "",
  freightCurrencyCode: "USD",
  freightFxRate: "1",
  freightFromContainer: false,
  otherCharges: "",
  otherChargesAccountId: "",
  otherChargesCurrencyCode: "USD",
  otherChargesFxRate: "1",
  otherChargesFromContainer: false,
  commissionFromContainer: false,
  containerCommissionCcy: "USD",
  commissionPersonName: "",
  commissionType: "PER_KG",
  commissionRate: "",
  commissionLedgerAccountId: "",
  commissionFxRate: "1",
  dutyAmount: "",
  dutyAccountId: "",
  dutyPending: false,
  dutyNotes: "",
  additionalCharges: [],
});

function useOffloadSetters(form: UseFormReturn<OffloadFormValues>) {
  const [, setOffloadDate] = useFormDialogValue(form, "offloadDate");
  const [, setSelectedContainerId] = useFormDialogValue(form, "selectedContainerId");
  const [, setActualReceivedKg] = useFormDialogValue(form, "actualReceivedKg");
  const [, setCostPerKg] = useFormDialogValue(form, "costPerKg");
  const [, setCurrencyCode] = useFormDialogValue(form, "currencyCode");
  const [, setFxRateToUsd] = useFormDialogValue(form, "fxRateToUsd");
  const [, setFreight] = useFormDialogValue(form, "freight");
  const [, setFreightAccountId] = useFormDialogValue(form, "freightAccountId");
  const [, setFreightCurrencyCode] = useFormDialogValue(form, "freightCurrencyCode");
  const [, setFreightFxRate] = useFormDialogValue(form, "freightFxRate");
  const [, setFreightFromContainer] = useFormDialogValue(form, "freightFromContainer");
  const [, setOtherCharges] = useFormDialogValue(form, "otherCharges");
  const [, setOtherChargesAccountId] = useFormDialogValue(form, "otherChargesAccountId");
  const [, setOtherChargesCurrencyCode] = useFormDialogValue(form, "otherChargesCurrencyCode");
  const [, setOtherChargesFxRate] = useFormDialogValue(form, "otherChargesFxRate");
  const [, setOtherChargesFromContainer] = useFormDialogValue(form, "otherChargesFromContainer");
  const [, setCommissionFromContainer] = useFormDialogValue(form, "commissionFromContainer");
  const [, setContainerCommissionCcy] = useFormDialogValue(form, "containerCommissionCcy");
  const [, setCommissionPersonName] = useFormDialogValue(form, "commissionPersonName");
  const [, setCommissionType] = useFormDialogValue(form, "commissionType");
  const [, setCommissionRate] = useFormDialogValue(form, "commissionRate");
  const [, setCommissionFxRate] = useFormDialogValue(form, "commissionFxRate");
  const [, setDutyAmount] = useFormDialogValue(form, "dutyAmount");
  const [, setDutyAccountId] = useFormDialogValue(form, "dutyAccountId");
  const [, setDutyPending] = useFormDialogValue(form, "dutyPending");
  return {
    setOffloadDate,
    setSelectedContainerId,
    setActualReceivedKg,
    setCostPerKg,
    setCurrencyCode,
    setFxRateToUsd,
    setFreight,
    setFreightAccountId,
    setFreightCurrencyCode,
    setFreightFxRate,
    setFreightFromContainer,
    setOtherCharges,
    setOtherChargesAccountId,
    setOtherChargesCurrencyCode,
    setOtherChargesFxRate,
    setOtherChargesFromContainer,
    setCommissionFromContainer,
    setContainerCommissionCcy,
    setCommissionPersonName,
    setCommissionType,
    setCommissionRate,
    setCommissionFxRate,
    setDutyAmount,
    setDutyAccountId,
    setDutyPending,
  };
}

/** Exchange rates being looked up, and the ones that could not be found. */
function useOffloadRateLookups() {
  const [freightFxRateLoading, setFreightFxRateLoading] = useState(false);
  const [freightFxRateManual, setFreightFxRateManual] = useState(false);
  const [otherChargesFxRateLoading, setOtherChargesFxRateLoading] = useState(false);
  const [otherChargesFxRateManual, setOtherChargesFxRateManual] = useState(false);
  const [commissionFxRateLoading, setCommissionFxRateLoading] = useState(false);
  const [commissionFxEffectiveDate, setCommissionFxEffectiveDate] = useState<string | null>(null);
  return {
    lookups: {
      freightFxRateLoading,
      freightFxRateManual,
      otherChargesFxRateLoading,
      otherChargesFxRateManual,
      commissionFxRateLoading,
      commissionFxEffectiveDate,
    },
    lookupSetters: {
      setFreightFxRateLoading,
      setFreightFxRateManual,
      setOtherChargesFxRateLoading,
      setOtherChargesFxRateManual,
      setCommissionFxRateLoading,
      setCommissionFxEffectiveDate,
    },
  };
}

export function useOffloadFormFields(open: boolean, availableContainers: OffloadContainer[]) {
  // Idempotency key is generated lazily on first submit and reused on retries.
  // Reset when the dialog closes or when the user selects a different container.
  const idempotencyKeyRef = useRef<string | null>(null);
  useEffect(() => {
    if (!open) idempotencyKeyRef.current = null;
  }, [open]);

  const form = useFormDialogForm(offloadSchema, emptyOffload());
  const values = form.watch();
  const { selectedContainerId, actualReceivedKg } = values;
  const setters = useOffloadSetters(form);
  const { lookups, lookupSetters } = useOffloadRateLookups();
  const extraCharges = useAdditionalCharges(form, values.currencyCode, values.fxRateToUsd);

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

  const fields: OffloadFormFields = { ...values, ...lookups, mixBatchAllocations: [] };

  /** Fixed total container value divided by the actual received weight. */
  const estimatedAvgCostKg = computeEstimatedAvgCostKg({ ...values, selectedContainer: selectedContainer ?? null });
  return {
    form,
    idempotencyKeyRef,
    ...setters,
    ...lookupSetters,
    currencyCode: values.currencyCode,
    fxRateToUsd: values.fxRateToUsd,
    freightCurrencyCode: values.freightCurrencyCode,
    freightFromContainer: values.freightFromContainer,
    otherChargesCurrencyCode: values.otherChargesCurrencyCode,
    otherChargesFromContainer: values.otherChargesFromContainer,
    containerCommissionCcy: values.containerCommissionCcy,
    ...extraCharges,
    selectedContainer,
    isSubsequentReceipt,
    partialReceiptInfo,
    receiptValue,
    fields,
    estimatedAvgCostKg,
  };
}
