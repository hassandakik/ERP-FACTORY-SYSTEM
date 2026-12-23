// Extracted from ./useFactorySuppliersModel.tsx to keep that module under the source-size cap.
import { useMutation, useQuery } from "@tanstack/react-query";
import { getQueryFn } from "@/lib/queryClient";
import { useCompany } from "@/contexts/CompanyContext";
import type { DirectContainer } from "./AssignContainersDialog";
import type { BulkFxPreview } from "./factorySupplierTypes";
import { changeExisting, refreshSuppliers } from "./refreshSuppliers";
import { useFactorySuppliersUiState } from "./useFactorySuppliersUiState";
import { API } from "@/lib/api/endpoints";

export function useFactorySuppliersDataModel() {
  const { selectedCompany } = useCompany();
  const companyId = selectedCompany?.id;
  const factorySuppliersUiState = useFactorySuppliersUiState();
  const {
    wrapAdminAction,
    AdminDialog,
    formatDisplayDate,
    toast,
    today,
    recordChanges,
    canCreateSupplier,
    canRecordSupplierPayment,
    canRecordFxTransfer,
    createOpen,
    setCreateOpen,
    editingSupplier,
    setEditingSupplier,
    pendingDelete,
    setPendingDelete,
    statementSupplierId,
    setStatementSupplierId,
    statementReturnToParent,
    setStatementReturnToParent,
    statDateFilter,
    setStatDateFilter,
    parentViewSupplierId,
    setParentViewSupplierId,
    showInactive,
    setShowInactive,
    createSubAccountParentId,
    setCreateSubAccountParentId,
    activeFilter,
    setActiveFilter,
    formData,
    setFormData,
    formRole,
    setFormRole,
    listIncludeOtw,
    setListIncludeOtw,
    moveContainerDialog,
    setMoveContainerDialog,
    supplierIncludeOtw,
    setSupplierIncludeOtw,
    collapsedStmtSections,
    setCollapsedStmtSections,
    brokerIncludeOtw,
    setBrokerIncludeOtw,
    assignTarget,
    setAssignTarget,
    paymentDialogSupplier,
    setPaymentDialogSupplier,
    paymentForm,
    setPaymentForm,
    fxConversionOpen,
    setFxConversionOpen,
    fxSourceType,
    setFxSourceType,
    fxConversionForm,
    setFxConversionForm,
    bulkFxOpen,
    setBulkFxOpen,
    bulkFxBrokerId,
    setBulkFxBrokerId,
    bulkFxBrokerName,
    setBulkFxBrokerName,
    bulkFxForm,
    setBulkFxForm,
    bulkFxPreview,
    setBulkFxPreview,
    editObComm,
    setEditObComm,
    suppliers,
    isLoading,
    statementData,
    statementLoading,
    statementError,
    brokerOverviewStatement,
    brokerOverviewLoading,
  } = factorySuppliersUiState;

  const { data: directContainersData, isLoading: directContainersLoading } = useQuery<DirectContainer[]>({
    queryKey: [API.factory.suppliers.path, parentViewSupplierId, "direct-containers", companyId],
    queryFn: (context) =>
      getQueryFn<DirectContainer[]>({ on401: "throw" })({
        ...context,
        queryKey: [`/api/factory/suppliers/${parentViewSupplierId}/direct-containers`],
      }),
    enabled: !!companyId && !!parentViewSupplierId && !statementSupplierId,
  });

  const { data: ledgerAccounts } = useQuery<{ id: number; name: string; code: string }[]>({
    queryKey: [API.ledgerAccounts.pickerWithHidden.path, companyId],
    enabled: !!companyId && !!paymentDialogSupplier,
    staleTime: 60_000,
    refetchOnWindowFocus: false,
  });

  const bulkFxPreviewMutation = useMutation({
    mutationFn: async () => {
      if (!bulkFxBrokerId) throw new Error("No broker selected");
      const response = await changeExisting(
        recordChanges,
        "POST",
        `/api/factory/suppliers/${bulkFxBrokerId}/bulk-fx-settlement`,
        {
          ...bulkFxForm,
          dryRun: true,
        }
      );
      return response.json() as Promise<BulkFxPreview>;
    },
    onSuccess: setBulkFxPreview,
    onError: (error: Error) => toast({ title: "Preview failed", description: error.message, variant: "destructive" }),
  });

  const bulkFxMutation = useMutation({
    mutationFn: async () => {
      if (!bulkFxBrokerId) throw new Error("No broker selected");
      const response = await changeExisting(
        recordChanges,
        "POST",
        `/api/factory/suppliers/${bulkFxBrokerId}/bulk-fx-settlement`,
        bulkFxForm
      );
      return response.json();
    },
    onSuccess: () => {
      setBulkFxOpen(false);
      setBulkFxPreview(null);
      refreshSuppliers();
      toast({ title: "Bulk FX Settlement recorded" });
    },
    onError: (error: Error) =>
      toast({ title: "Settlement failed", description: error.message, variant: "destructive" }),
  });
  return {
    AdminDialog,
    activeFilter,
    assignTarget,
    brokerIncludeOtw,
    brokerOverviewLoading,
    brokerOverviewStatement,
    bulkFxBrokerId,
    bulkFxBrokerName,
    bulkFxForm,
    bulkFxMutation,
    bulkFxOpen,
    bulkFxPreview,
    bulkFxPreviewMutation,
    canCreateSupplier,
    canRecordFxTransfer,
    canRecordSupplierPayment,
    collapsedStmtSections,
    createOpen,
    createSubAccountParentId,
    directContainersData,
    directContainersLoading,
    editObComm,
    editingSupplier,
    formData,
    formRole,
    formatDisplayDate,
    fxConversionForm,
    fxConversionOpen,
    fxSourceType,
    isLoading,
    ledgerAccounts,
    listIncludeOtw,
    moveContainerDialog,
    parentViewSupplierId,
    paymentDialogSupplier,
    paymentForm,
    pendingDelete,
    recordChanges,
    setActiveFilter,
    setAssignTarget,
    setBrokerIncludeOtw,
    setBulkFxBrokerId,
    setBulkFxBrokerName,
    setBulkFxForm,
    setBulkFxOpen,
    setBulkFxPreview,
    setCollapsedStmtSections,
    setCreateOpen,
    setCreateSubAccountParentId,
    setEditObComm,
    setEditingSupplier,
    setFormData,
    setFormRole,
    setFxConversionForm,
    setFxConversionOpen,
    setFxSourceType,
    setListIncludeOtw,
    setMoveContainerDialog,
    setParentViewSupplierId,
    setPaymentDialogSupplier,
    setPaymentForm,
    setPendingDelete,
    setShowInactive,
    setStatDateFilter,
    setStatementReturnToParent,
    setStatementSupplierId,
    setSupplierIncludeOtw,
    showInactive,
    statDateFilter,
    statementData,
    statementError,
    statementLoading,
    statementReturnToParent,
    statementSupplierId,
    supplierIncludeOtw,
    suppliers,
    toast,
    today,
    wrapAdminAction,
  };
}
