// Extracted from ./useFactorySuppliersModel.tsx to keep that module under the source-size cap.
import { useMutation, useQuery } from "@tanstack/react-query";
import { queryClient } from "@/lib/queryClient";
import { factoryApiRequest } from "@/lib/factoryApi";
import type { DirectContainer } from "./AssignContainersDialog";
import type { BulkFxPreview } from "./factorySupplierTypes";
import { responseMessage } from "./useFactorySuppliersModelTypes";
import { useFactorySuppliersModelPart1Part1 } from "./useFactorySuppliersModelPart1Part1";

export function useFactorySuppliersModelPart1() {
  const step1Result = useFactorySuppliersModelPart1Part1();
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
    expandedSupplierIds,
    setExpandedSupplierIds,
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
    moveTargetSupplierId,
    setMoveTargetSupplierId,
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
    obEditSupplier,
    setObEditSupplier,
    obEditValue,
    setObEditValue,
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
    dueDialogSupplier,
    setDueDialogSupplier,
    suppliers,
    isLoading,
    statementData,
    statementLoading,
    statementError,
    brokerOverviewStatement,
    brokerOverviewLoading,
  } = step1Result;

  const { data: directContainersData, isLoading: directContainersLoading } = useQuery<DirectContainer[]>({
    queryKey: ["/api/factory/suppliers", parentViewSupplierId, "direct-containers"],
    queryFn: async () => {
      const response = await factoryApiRequest(
        "GET",
        `/api/factory/suppliers/${parentViewSupplierId}/direct-containers`
      );
      if (!response.ok) throw new Error("Failed to load direct containers");
      return response.json() as Promise<DirectContainer[]>;
    },
    enabled: !!parentViewSupplierId && !statementSupplierId,
  });

  const { data: ledgerAccounts } = useQuery<{ id: number; name: string; code: string }[]>({
    queryKey: ["/api/ledger-accounts?includeHidden=true"],
    staleTime: 60_000,
    refetchOnWindowFocus: false,
  });

  const bulkFxPreviewMutation = useMutation({
    mutationFn: async () => {
      if (!recordChanges.allowed) throw new Error(recordChanges.reason ?? "");
      if (!bulkFxBrokerId) throw new Error("No broker selected");
      const response = await factoryApiRequest("POST", `/api/factory/suppliers/${bulkFxBrokerId}/bulk-fx-settlement`, {
        ...bulkFxForm,
        dryRun: true,
      });
      if (!response.ok) throw new Error(responseMessage(await response.json().catch(() => ({})), "Preview failed"));
      return response.json() as Promise<BulkFxPreview>;
    },
    onSuccess: setBulkFxPreview,
    onError: (error: Error) => toast({ title: "Preview failed", description: error.message, variant: "destructive" }),
  });

  const bulkFxMutation = useMutation({
    mutationFn: async () => {
      if (!recordChanges.allowed) throw new Error(recordChanges.reason ?? "");
      if (!bulkFxBrokerId) throw new Error("No broker selected");
      const response = await factoryApiRequest(
        "POST",
        `/api/factory/suppliers/${bulkFxBrokerId}/bulk-fx-settlement`,
        bulkFxForm
      );
      if (!response.ok)
        throw new Error(responseMessage(await response.json().catch(() => ({})), "Failed to record bulk settlement"));
      return response.json();
    },
    onSuccess: () => {
      setBulkFxOpen(false);
      setBulkFxPreview(null);
      queryClient.invalidateQueries({ queryKey: ["/api/factory/suppliers"] });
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
    dueDialogSupplier,
    editObComm,
    editingSupplier,
    expandedSupplierIds,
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
    moveTargetSupplierId,
    obEditSupplier,
    obEditValue,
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
    setDueDialogSupplier,
    setEditObComm,
    setEditingSupplier,
    setExpandedSupplierIds,
    setFormData,
    setFormRole,
    setFxConversionForm,
    setFxConversionOpen,
    setFxSourceType,
    setListIncludeOtw,
    setMoveContainerDialog,
    setMoveTargetSupplierId,
    setObEditSupplier,
    setObEditValue,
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
