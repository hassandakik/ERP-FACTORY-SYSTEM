// Extracted from ./useFactorySuppliersModel.tsx to keep that module under the source-size cap.
import { useSaveAction } from "@/hooks/use-save-action";
import { useMemo } from "react";
import { factoryApiRequest } from "@/lib/factoryApi";
import {
  factorySupplierStatusRequest,
  type FxConversionForm,
  type PaymentForm,
  type SupplierFormData,
  type SupplierPatch,
} from "./useFactorySuppliersModelTypes";
import { changeExisting, refreshSuppliers } from "./refreshSuppliers";
import { useFactorySuppliersDataModel } from "./useFactorySuppliersDataModel";
import { useFactorySupplierContainerMutations } from "./useFactorySupplierContainerMutations";
import { deriveFactorySuppliersDirectory } from "./deriveFactorySuppliersDirectory";
import { API } from "@/lib/api/endpoints";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factorySuppliersCatalog } from "@/i18n/catalog/factory-suppliers";

export function useFactorySuppliersMutations({
  activeFilter,
  createSubAccountParentId,
  directContainersData,
  recordChanges,
  setAssignTarget,
  setCreateOpen,
  setEditObComm,
  setEditingSupplier,
  setFormData,
  setFormRole,
  setFxConversionOpen,
  setMoveContainerDialog,
  setPaymentDialogSupplier,
  showInactive,
  statementData,
  suppliers,
  toast,
}: Pick<
  Awaited<ReturnType<typeof useFactorySuppliersDataModel>>,
  | "activeFilter"
  | "createSubAccountParentId"
  | "directContainersData"
  | "recordChanges"
  | "setAssignTarget"
  | "setCreateOpen"
  | "setEditObComm"
  | "setEditingSupplier"
  | "setFormData"
  | "setFormRole"
  | "setFxConversionOpen"
  | "setMoveContainerDialog"
  | "setPaymentDialogSupplier"
  | "showInactive"
  | "statementData"
  | "suppliers"
  | "toast"
>) {
  const { t } = useModuleTranslation(factorySuppliersCatalog);
  const fxConversionMutation = useSaveAction({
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
      return response.json();
    },
    success: t("factory-suppliers.fxTransferRecorded"),
    onSaved: () => {
      refreshSuppliers();
      setFxConversionOpen(false);
    },
    errorTitle: t("factory-suppliers.failedToRecordFx"),
  });

  const paymentMutation = useSaveAction({
    mutationFn: paymentRequest,
    success: t("factory-suppliers.paymentRecorded"),
    onSaved: () => {
      refreshSuppliers();
      setPaymentDialogSupplier(null);
    },
    errorTitle: t("factory-suppliers.failedToRecordPayment"),
  });

  const deletePaymentMutation = useSaveAction({
    mutationFn: async (id: number) => {
      return changeExisting(recordChanges, "DELETE", `/api/factory/supplier-payments/${id}`);
    },
    onSaved: () => refreshSuppliers(),
    errorTitle: t("factory-suppliers.failedToDeletePayment"),
  });
  const deleteFxTransferMutation = useSaveAction({
    mutationFn: async (id: number) => {
      return changeExisting(recordChanges, "DELETE", `/api/factory/supplier-fx-transfers/${id}`);
    },
    onSaved: () => refreshSuppliers(),
    errorTitle: t("factory-suppliers.failedToDeleteFx"),
  });
  const deleteObCommissionMutation = useSaveAction({
    mutationFn: async (id: number) => {
      // DELETE on this record would remove the opening raw stock itself, not only its commission.
      return changeExisting(recordChanges, "PATCH", `/api/factory/raw-stock/opening-balance/${id}`, {
        commissionAmount: "0",
      });
    },
    onSaved: () => refreshSuppliers(),
    errorTitle: t("factory-suppliers.failedToDeleteCommission"),
  });
  const createMutation = useSaveAction({
    mutationFn: async (data: SupplierFormData) => factoryApiRequest("POST", API.factory.suppliers.path, data),
    success: t("factory-suppliers.supplierCreated"),
    onSaved: () => {
      setCreateOpen(false);
      resetForm();
      refreshSuppliers();
    },
    errorTitle: t("factory-suppliers.failedToCreateSupplier"),
  });
  const updateMutation = useSaveAction({
    mutationFn: async (data: SupplierPatch) => {
      return changeExisting(recordChanges, "PATCH", `/api/factory/suppliers/${data.id}`, data);
    },
    invalidate: [["/api/factory/net-position"]],
    onSaved: () => {
      setEditingSupplier(null);
      refreshSuppliers();
    },
    errorTitle: t("factory-suppliers.failedToUpdateSupplier"),
  });
  const deactivateMutation = useSaveAction({
    mutationFn: async (id: number) => {
      const { method, url } = factorySupplierStatusRequest(id, false);
      return changeExisting(recordChanges, method, url);
    },
    onSaved: () => refreshSuppliers(),
    errorTitle: t("factory-suppliers.failedToDeactivateSupplier"),
  });
  const reactivateMutation = useSaveAction({
    mutationFn: async (id: number) => {
      const { method, url } = factorySupplierStatusRequest(id, true);
      return changeExisting(recordChanges, method, url);
    },
    onSaved: () => refreshSuppliers(),
    errorTitle: t("factory-suppliers.failedToReactivateSupplier"),
  });
  const permanentDeleteMutation = useSaveAction({
    mutationFn: async (id: number) => {
      return changeExisting(recordChanges, "DELETE", `${API.factory.suppliers.path}/${id}/permanent`);
    },
    onSaved: () => refreshSuppliers(),
    errorTitle: t("factory-suppliers.failedToDeleteSupplier"),
  });
  const renameSupplierMutation = useSaveAction({
    mutationFn: async ({ id, name }: { id: number; name: string }) => {
      return changeExisting(recordChanges, "PATCH", `/api/factory/suppliers/${id}`, { name });
    },
    onSaved: () => refreshSuppliers(),
    errorTitle: t("factory-suppliers.failedToRenameSupplier"),
  });
  const makeBrokerMutation = useSaveAction({
    mutationFn: async ({ id, isBroker }: { id: number; isBroker: boolean }) => {
      const response = await changeExisting(recordChanges, "PATCH", `/api/factory/suppliers/${id}/set-broker`, {
        isBroker,
      });
      return response.json();
    },
    success: (_data, variables) =>
      variables.isBroker ? t("factory-suppliers.supplierMarkedAsBroker") : t("factory-suppliers.brokerFlagRemoved"),
    onSaved: () => {
      refreshSuppliers();
    },
    errorTitle: t("factory-suppliers.failedToUpdateSupplier"),
  });

  const { moveContainerMutation, assignContainersMutation, updateObCommissionMutation } =
    useFactorySupplierContainerMutations({
      recordChanges,
      setAssignTarget,
      setEditObComm,
      setMoveContainerDialog,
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

async function paymentRequest(data: PaymentForm) {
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
  return response.json();
}
