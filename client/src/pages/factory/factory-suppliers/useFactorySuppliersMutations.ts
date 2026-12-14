// Extracted from ./useFactorySuppliersModel.tsx to keep that module under the source-size cap.
import { useMutation } from "@tanstack/react-query";
import { useMemo } from "react";
import { queryClient } from "@/lib/queryClient";
import { factoryApiRequest } from "@/lib/factoryApi";
import {
  factorySupplierStatusRequest,
  responseMessage,
  type FxConversionForm,
  type PaymentForm,
  type SupplierFormData,
  type SupplierPatch,
} from "./useFactorySuppliersModelTypes";
import { useFactorySuppliersDataModel } from "./useFactorySuppliersDataModel";
import { useFactorySupplierContainerMutations } from "./useFactorySupplierContainerMutations";
import { deriveFactorySuppliersDirectory } from "./deriveFactorySuppliersDirectory";
import { API } from "@/lib/api/endpoints";

export function useFactorySuppliersMutations({
  activeFilter,
  createSubAccountParentId,
  directContainersData,
  parentViewSupplierId,
  recordChanges,
  setAssignTarget,
  setCreateOpen,
  setEditObComm,
  setEditingSupplier,
  setFormData,
  setFormRole,
  setFxConversionOpen,
  setMoveContainerDialog,
  setMoveTargetSupplierId,
  setObEditSupplier,
  setPaymentDialogSupplier,
  showInactive,
  statementData,
  statementSupplierId,
  suppliers,
  toast,
}: Pick<
  Awaited<ReturnType<typeof useFactorySuppliersDataModel>>,
  | "activeFilter"
  | "createSubAccountParentId"
  | "directContainersData"
  | "parentViewSupplierId"
  | "recordChanges"
  | "setAssignTarget"
  | "setCreateOpen"
  | "setEditObComm"
  | "setEditingSupplier"
  | "setFormData"
  | "setFormRole"
  | "setFxConversionOpen"
  | "setMoveContainerDialog"
  | "setMoveTargetSupplierId"
  | "setObEditSupplier"
  | "setPaymentDialogSupplier"
  | "showInactive"
  | "statementData"
  | "statementSupplierId"
  | "suppliers"
  | "toast"
>) {
  const fxConversionMutation = useMutation({
    mutationFn: async (data: FxConversionForm) => {
      const displayRate = parseFloat(data.fxRateToUsd) || 0;
      const amount = parseFloat(data.amount) || 0;
      const payload = {
        fromSupplierId: data.fromSupplierId,
        toSupplierId: data.toSupplierId,
        fromCurrencyCode: data.selectedCurrency,
        fromAmount: data.amount,
        fxRateToUsd: (1 / displayRate).toFixed(6),
        toAmountUsd: (amount * displayRate).toFixed(4),
        date: data.date,
        notes: data.notes || null,
        sourceType: data.sourceType || "supplier",
        effectiveDate: data.effectiveDate || null,
      };
      const response = await factoryApiRequest("POST", "/api/factory/supplier-fx-transfers", payload);
      if (!response.ok) throw new Error("Failed to record FX transfer");
      return response.json();
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: [API.factory.suppliers.path] });
      setFxConversionOpen(false);
      toast({ title: "FX Transfer recorded" });
    },
  });

  const paymentMutation = useMutation({
    mutationFn: async (data: PaymentForm) => {
      const rate = parseFloat(data.fxRateToUsd) || 1;
      const amount = parseFloat(data.amount) || 0;
      const response = await factoryApiRequest("POST", "/api/factory/supplier-payments", {
        supplierId: data.supplierId,
        date: data.date,
        amount: data.amount,
        currencyCode: data.currencyCode,
        fxRateToUsd: data.fxRateToUsd,
        amountUsd: (data.currencyCode === "USD" ? amount : amount / rate).toFixed(4),
        paidFromAccountId: data.paidFromAccountId ? parseInt(data.paidFromAccountId) : null,
        notes: data.notes || null,
        effectiveDate: data.effectiveDate || null,
      });
      if (!response.ok) throw new Error("Failed to record payment");
      return response.json();
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: [API.factory.suppliers.path] });
      setPaymentDialogSupplier(null);
      toast({ title: "Payment recorded" });
    },
  });

  const deletePaymentMutation = useMutation({
    mutationFn: async (id: number) => {
      if (!recordChanges.allowed) throw new Error(recordChanges.reason ?? "");
      return factoryApiRequest("DELETE", `/api/factory/supplier-payments/${id}`);
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: [API.factory.suppliers.path] }),
  });
  const deleteFxTransferMutation = useMutation({
    mutationFn: async (id: number) => {
      if (!recordChanges.allowed) throw new Error(recordChanges.reason ?? "");
      return factoryApiRequest("DELETE", `/api/factory/supplier-fx-transfers/${id}`);
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: [API.factory.suppliers.path] }),
  });
  const deleteObCommissionMutation = useMutation({
    mutationFn: async (id: number) => {
      if (!recordChanges.allowed) throw new Error(recordChanges.reason ?? "");
      return factoryApiRequest("DELETE", `/api/factory/raw-stock/opening-balance/${id}`);
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: [API.factory.suppliers.path] }),
  });
  const createMutation = useMutation({
    mutationFn: async (data: SupplierFormData) => factoryApiRequest("POST", API.factory.suppliers.path, data),
    onSuccess: () => {
      setCreateOpen(false);
      resetForm();
      void queryClient.invalidateQueries({ queryKey: [API.factory.suppliers.path] });
      toast({ title: "Supplier created" });
    },
    onError: (error: Error) =>
      toast({ title: "Failed to create supplier", description: error.message, variant: "destructive" }),
  });
  const updateMutation = useMutation({
    mutationFn: async (data: SupplierPatch) => {
      if (!recordChanges.allowed) throw new Error(recordChanges.reason ?? "");
      return factoryApiRequest("PATCH", `/api/factory/suppliers/${data.id}`, data);
    },
    onSuccess: () => {
      setEditingSupplier(null);
      void queryClient.invalidateQueries({ queryKey: [API.factory.suppliers.path] });
      void queryClient.invalidateQueries({ queryKey: ["/api/factory/suppliers/with-balances"] });
      void queryClient.invalidateQueries({ queryKey: ["/api/factory/net-position"] });
    },
    onError: (error: Error) =>
      toast({ title: "Failed to update supplier", description: error.message, variant: "destructive" }),
  });
  const obEditMutation = useMutation({
    mutationFn: async (data: { id: number; openingBalance: string }) => {
      if (!recordChanges.allowed) throw new Error(recordChanges.reason ?? "");
      return factoryApiRequest("PATCH", `/api/factory/suppliers/${data.id}/opening-balance`, {
        openingBalance: data.openingBalance,
      });
    },
    onSuccess: () => {
      setObEditSupplier(null);
      void queryClient.invalidateQueries({ queryKey: [API.factory.suppliers.path] });
    },
  });
  const deactivateMutation = useMutation({
    mutationFn: async (id: number) => {
      if (!recordChanges.allowed) throw new Error(recordChanges.reason ?? "");
      const { method, url } = factorySupplierStatusRequest(id, false);
      return factoryApiRequest(method, url);
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: [API.factory.suppliers.path] }),
  });
  const reactivateMutation = useMutation({
    mutationFn: async (id: number) => {
      if (!recordChanges.allowed) throw new Error(recordChanges.reason ?? "");
      const { method, url } = factorySupplierStatusRequest(id, true);
      return factoryApiRequest(method, url);
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: [API.factory.suppliers.path] }),
  });
  const permanentDeleteMutation = useMutation({
    mutationFn: async (id: number) => {
      if (!recordChanges.allowed) throw new Error(recordChanges.reason ?? "");
      return factoryApiRequest("DELETE", `/api/factory/suppliers/${id}`);
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: [API.factory.suppliers.path] }),
  });
  const renameSupplierMutation = useMutation({
    mutationFn: async ({ id, name }: { id: number; name: string }) => {
      if (!recordChanges.allowed) throw new Error(recordChanges.reason ?? "");
      return factoryApiRequest("PATCH", `/api/factory/suppliers/${id}`, { name });
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: [API.factory.suppliers.path] });
      void queryClient.invalidateQueries({ queryKey: [API.factory.suppliers.path, statementSupplierId, "statement"] });
    },
  });
  const makeBrokerMutation = useMutation({
    mutationFn: async ({ id, isBroker }: { id: number; isBroker: boolean }) => {
      if (!recordChanges.allowed) throw new Error(recordChanges.reason ?? "");
      const response = await factoryApiRequest("PATCH", `/api/factory/suppliers/${id}/set-broker`, { isBroker });
      if (!response.ok) throw new Error(responseMessage(await response.json().catch(() => ({})), "Failed"));
      return response.json();
    },
    onSuccess: (_data, variables) => {
      void queryClient.invalidateQueries({ queryKey: [API.factory.suppliers.path] });
      toast({ title: variables.isBroker ? "Supplier marked as Broker" : "Broker flag removed" });
    },
    onError: (error: Error) => toast({ title: "Failed", description: error.message, variant: "destructive" }),
  });

  const { moveContainerMutation, assignContainersMutation, updateObCommissionMutation } =
    useFactorySupplierContainerMutations({
      parentViewSupplierId,
      recordChanges,
      setAssignTarget,
      setEditObComm,
      setMoveContainerDialog,
      setMoveTargetSupplierId,
      toast,
    });

  const {
    activeSuppliers,
    allSuppliers,
    brokerCount,
    directContainers,
    filteredTopLevel,
    isBrokerStatement,
    standaloneCount,
    subAccountsByParent,
    totalContainers,
    totalUsdOverpaid,
    totalUsdOwed,
    unpricedSupplierCount,
  } = useMemo(
    () =>
      deriveFactorySuppliersDirectory({ activeFilter, directContainersData, showInactive, statementData, suppliers }),
    [activeFilter, directContainersData, showInactive, statementData, suppliers]
  );

  const resetForm = (overrideParentId?: number | null) => {
    const parentId = overrideParentId !== undefined ? overrideParentId : createSubAccountParentId;
    setFormData({ name: "", contactPerson: "", phone: "", email: "", address: "", notes: "", parentId });
    setFormRole(parentId ? "linked" : "standalone");
  };
  return {
    activeSuppliers,
    allSuppliers,
    assignContainersMutation,
    brokerCount,
    createMutation,
    deactivateMutation,
    deleteFxTransferMutation,
    deleteObCommissionMutation,
    deletePaymentMutation,
    directContainers,
    filteredTopLevel,
    fxConversionMutation,
    isBrokerStatement,
    makeBrokerMutation,
    moveContainerMutation,
    obEditMutation,
    paymentMutation,
    permanentDeleteMutation,
    reactivateMutation,
    renameSupplierMutation,
    resetForm,
    standaloneCount,
    subAccountsByParent,
    totalContainers,
    totalUsdOverpaid,
    totalUsdOwed,
    unpricedSupplierCount,
    updateMutation,
    updateObCommissionMutation,
  };
}
