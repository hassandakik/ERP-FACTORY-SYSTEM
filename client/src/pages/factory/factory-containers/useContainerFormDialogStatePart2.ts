// Extracted from ./useContainerFormDialogState.ts
import { useEffect } from "react";
import { useMutation } from "@tanstack/react-query";
import { queryClient } from "@/lib/queryClient";
import { factoryApiRequest } from "@/lib/factoryApi";
import {
  ensureDatedAutoFxRate,
  type ContainerFormDialogProps,
  type FormData,
} from "./ContainerFormDialogEnsureDatedAutoFxRate";
import type { useContainerFormDialogStatePart1 } from "./useContainerFormDialogStatePart1";

export function useContainerFormDialogStatePart2(
  {
    setFormData,
    currency,
    formData,
    fxRateSource,
    fxRate,
    otherChargeLines,
    toast,
    resetForm,
  }: Pick<
    ReturnType<typeof useContainerFormDialogStatePart1>,
    "setFormData" | "currency" | "formData" | "fxRateSource" | "fxRate" | "otherChargeLines" | "toast" | "resetForm"
  >,
  editingContainer: ContainerFormDialogProps["editingContainer"],
  suppliers: ContainerFormDialogProps["suppliers"],
  onClose: ContainerFormDialogProps["onClose"]
) {
  useEffect(() => {
    if (!editingContainer) setFormData((f) => ({ ...f, commissionCurrencyCode: currency }));
  }, [currency, editingContainer, setFormData]);

  useEffect(() => {
    if (!formData.supplierId) {
      setFormData((f) => ({ ...f, commissionSupplierId: "" }));
      return;
    }
    const sup = suppliers?.find((s) => s.id === parseInt(formData.supplierId));
    if (sup?.parentId) setFormData((f) => ({ ...f, commissionSupplierId: String(sup.parentId) }));
    else if (!formData.commissionSupplierId) setFormData((f) => ({ ...f, commissionSupplierId: "" }));
  }, [formData.commissionSupplierId, formData.supplierId, suppliers, setFormData]);

  const activeSuppliers = suppliers?.filter((s) => s.isActive) ?? [];
  const brokerIdNum = formData.commissionSupplierId ? parseInt(formData.commissionSupplierId) : null;
  const filteredSupplierList = brokerIdNum
    ? activeSuppliers.filter((s) => s.parentId === brokerIdNum || !s.parentId)
    : activeSuppliers;
  const selectedSupplier = formData.supplierId
    ? (activeSuppliers.find((s) => s.id === parseInt(formData.supplierId)) ?? null)
    : null;
  const brokerMismatch = !!(
    selectedSupplier?.parentId &&
    formData.commissionSupplierId &&
    selectedSupplier.parentId !== parseInt(formData.commissionSupplierId)
  );

  const createMutation = useMutation({
    mutationFn: async (data: FormData) => {
      if (fxRateSource === "auto") await ensureDatedAutoFxRate(currency, data.arrivalDate);
      const freightAmt = parseFloat(data.freight || "0");
      const freightPaidBy = data.freightPaidBy || "supplier";
      const payload = {
        ...data,
        supplierId: data.supplierId ? parseInt(data.supplierId) : null,
        currencyCode: currency,
        fxRateToUsd: fxRateSource === "manual" ? fxRate : undefined,
        fxRateSource,
        commissionAmount: data.commissionAmount || "0",
        commissionCurrencyCode: data.commissionCurrencyCode || currency,
        commissionAccountId: data.commissionAccountId ? parseInt(data.commissionAccountId) : null,
        commissionSupplierId: data.commissionSupplierId ? parseInt(data.commissionSupplierId) : null,
        commissionNotes: data.commissionNotes || null,
        freight: data.freight || "0",
        freightCurrencyCode: data.freightCurrencyCode || "USD",
        freightAccountId: data.freightAccountId ? parseInt(data.freightAccountId) : null,
        // Always send payer fields explicitly — never rely on spread alone
        freightPaidBy,
        freightOwnAccountId:
          freightAmt > 0 && freightPaidBy === "own" && data.freightOwnAccountId
            ? parseInt(data.freightOwnAccountId)
            : null,
        freightSupplierId:
          freightAmt > 0 && freightPaidBy === "supplier" && data.freightSupplierId
            ? parseInt(data.freightSupplierId)
            : null,
        otherCharges: "0",
        otherChargesAccountId: null,
      };
      const res = await factoryApiRequest("POST", "/api/factory/containers", payload);
      if (!res.ok) {
        const err = await res.json();
        throw new Error(err.message || "Failed to create container");
      }
      const container = await res.json();
      await factoryApiRequest("POST", `/api/factory/containers/${container.id}/other-charges/sync`, {
        charges: otherChargeLines
          .filter((l) => parseFloat(l.amount || "0") > 0)
          .map((l) => ({
            description: l.narration?.trim() || "Other Charge",
            amount: l.amount,
            currencyCode: l.currencyCode || currency,
            ledgerAccountId: l.ledgerAccountId ? parseInt(l.ledgerAccountId) : null,
          })),
      });
      return container;
    },
    onSuccess: (_, vars) => {
      queryClient.invalidateQueries({ queryKey: ["/api/factory/containers"] });
      queryClient.invalidateQueries({ queryKey: ["/api/factory/suppliers/with-balances"] });
      queryClient.invalidateQueries({ queryKey: ["/api/factory/suppliers"] });
      toast({
        title: "Container saved",
        description:
          parseFloat(vars.commissionAmount || "0") > 0 ? "Broker commission added." : "Container created successfully.",
      });
      resetForm();
      onClose();
    },
    onError: (err: Error) => {
      if ((err as { _handledGlobally?: boolean })?._handledGlobally) return;
      toast({ title: "Save failed", description: err.message, variant: "destructive" });
    },
  });
  return { activeSuppliers, filteredSupplierList, selectedSupplier, brokerMismatch, createMutation };
}
