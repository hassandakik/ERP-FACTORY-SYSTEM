// Extracted from ./useBalesHistoryModel.tsx to keep that module under the source-size cap.
import type { ClientErrorLike } from "@/lib/clientError";
import { useMutation, useQuery } from "@tanstack/react-query";
import { queryClient } from "@/lib/queryClient";
import { companyQueryKey } from "@/lib/companyQueryScope";
import { useBalesHistoryUiState } from "./useBalesHistoryUiState";
import { API } from "@/lib/api/endpoints";

export function useBalesHistoryDataModel() {
  const balesHistoryUiState = useBalesHistoryUiState();
  const {
    selectedCompany,
    wrapAdminAction,
    AdminDialog,
    recordChanges,
    showExportDialog,
    setShowExportDialog,
    exportFrom,
    setExportFrom,
    exportTo,
    setExportTo,
    exportLoading,
    designColors,
    searchTerm,
    setSearchTerm,
    batchFilter,
    statusFilter,
    setStatusFilter,
    dateFilter,
    setDateFilter,
    currentPage,
    setCurrentPage,
    deleteConfirm,
    setDeleteConfirm,
    selectedIds,
    setSelectedIds,
    bulkStatus,
    setBulkStatus,
    editingNameId,
    setEditingNameId,
    editingNameValue,
    setEditingNameValue,
    designPickerOpen,
    setDesignPickerOpen,
    pendingReprintLabels,
    setPendingReprintLabels,
    repackConfirm,
    setRepackConfirm,
    returnToStockBale,
    setReturnToStockBale,
    expandedGroups,
    setExpandedGroups,
    nameInputRef,
    reimportFileRef,
    namesFileRef,
    removeDialogOpen,
    setRemoveDialogOpen,
    supervisorUsername,
    setSupervisorUsername,
    supervisorPassword,
    setSupervisorPassword,
    removalReason,
    setRemovalReason,
    authError,
    setAuthError,
    importingNames,
    setImportingNames,
    reimporting,
    setReimporting,
    toast,
    modeApiRequest,
    weightEditBale,
    setWeightEditBale,
    handleExport,
    myAccess,
    balesResponse,
    isLoading,
  } = balesHistoryUiState;

  // Extract flat items + pagination metadata from the paginated response.
  const balesData = balesResponse?.items ?? null;
  const serverTotalPages = balesResponse?.totalPages ?? 1;
  const serverTotal = balesResponse?.total ?? 0;

  const deleteBale = useMutation({
    mutationFn: async (id: number) => {
      if (!recordChanges.allowed) throw new Error(recordChanges.reason ?? "");
      return await modeApiRequest("DELETE", `/api/factory/bales/${id}`, {});
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: [API.factory.bales.path] });
      void queryClient.invalidateQueries({
        queryKey: ["/api/factory/customer-orders/loading-list/priority-scan-configs"],
      });
      void queryClient.invalidateQueries({ queryKey: ["/api/factory/customer-orders/loading-list"] });
      void queryClient.invalidateQueries({ queryKey: ["/api/factory/location-inventory"] });
      void queryClient.invalidateQueries({ queryKey: [API.factory.daybook.path] });
      toast({ title: "Bale deleted" });
      setDeleteConfirm(null);
    },
    onError: (error: ClientErrorLike) => {
      if ((error as { _handledGlobally?: boolean })?._handledGlobally) return;
      toast({ title: "Error deleting bale", description: error.message, variant: "destructive" });
      setDeleteConfirm(null);
    },
  });

  const updateStatus = useMutation({
    mutationFn: async ({ id, status }: { id: number; status: string }) => {
      if (!recordChanges.allowed) throw new Error(recordChanges.reason ?? "");
      return await modeApiRequest("PATCH", `/api/factory/bales/${id}/status`, { status });
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: [API.factory.bales.path] });
      void queryClient.invalidateQueries({
        queryKey: ["/api/factory/customer-orders/loading-list/priority-scan-configs"],
      });
      void queryClient.invalidateQueries({ queryKey: ["/api/factory/customer-orders/loading-list"] });
      toast({ title: "Status updated" });
    },
    onError: (error: ClientErrorLike) => {
      if ((error as { _handledGlobally?: boolean })?._handledGlobally) return;
      toast({ title: "Error updating status", description: error.message, variant: "destructive" });
    },
  });

  const bulkUpdateStatus = useMutation({
    mutationFn: async ({ ids, status }: { ids: number[]; status: string }) => {
      if (!recordChanges.allowed) throw new Error(recordChanges.reason ?? "");
      return await modeApiRequest("PATCH", "/api/factory/bales/bulk-status", { ids, status });
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: [API.factory.bales.path] });
      void queryClient.invalidateQueries({
        queryKey: ["/api/factory/customer-orders/loading-list/priority-scan-configs"],
      });
      void queryClient.invalidateQueries({ queryKey: ["/api/factory/customer-orders/loading-list"] });
      setSelectedIds(new Set());
      setBulkStatus("");
      toast({ title: "Bulk status updated" });
    },
    onError: (error: ClientErrorLike) => {
      if ((error as { _handledGlobally?: boolean })?._handledGlobally) return;
      toast({ title: "Error updating status", description: error.message, variant: "destructive" });
    },
  });

  const updateProductName = useMutation({
    mutationFn: async ({ id, name }: { id: number; name: string }) => {
      if (!recordChanges.allowed) throw new Error(recordChanges.reason ?? "");
      return await modeApiRequest("PATCH", `/api/factory/bales/${id}/product-name`, { name });
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: [API.factory.bales.path] });
      void queryClient.invalidateQueries({ queryKey: [API.factory.baleProducts.path] });
      setEditingNameId(null);
      toast({ title: "Product name updated" });
    },
    onError: (error: ClientErrorLike) => {
      if ((error as { _handledGlobally?: boolean })?._handledGlobally) return;
      toast({ title: "Error updating name", description: error.message, variant: "destructive" });
    },
  });

  const { data: returnToStockOrderInfo, isLoading: orderInfoLoading } = useQuery({
    queryKey: companyQueryKey(API.factory.bales.path, selectedCompany?.id, returnToStockBale?.bale?.id, "order-info"),
    queryFn: async () => {
      if (!returnToStockBale) return null;
      const res = await modeApiRequest("GET", `/api/factory/bales/${returnToStockBale.bale.id}/order-info`);
      if (!res.ok) return null;
      return res.json();
    },
    enabled: Boolean(selectedCompany?.id) && !!returnToStockBale,
  });
  return {
    AdminDialog,
    authError,
    balesData,
    batchFilter,
    bulkStatus,
    bulkUpdateStatus,
    currentPage,
    dateFilter,
    deleteBale,
    deleteConfirm,
    designColors,
    designPickerOpen,
    editingNameId,
    editingNameValue,
    expandedGroups,
    exportFrom,
    exportLoading,
    exportTo,
    handleExport,
    importingNames,
    isLoading,
    modeApiRequest,
    myAccess,
    nameInputRef,
    namesFileRef,
    orderInfoLoading,
    pendingReprintLabels,
    recordChanges,
    reimportFileRef,
    reimporting,
    removalReason,
    removeDialogOpen,
    repackConfirm,
    returnToStockBale,
    returnToStockOrderInfo,
    searchTerm,
    selectedIds,
    serverTotal,
    serverTotalPages,
    setAuthError,
    setBulkStatus,
    setCurrentPage,
    setDateFilter,
    setDeleteConfirm,
    setDesignPickerOpen,
    setEditingNameId,
    setEditingNameValue,
    setExpandedGroups,
    setExportFrom,
    setExportTo,
    setImportingNames,
    setPendingReprintLabels,
    setReimporting,
    setRemovalReason,
    setRemoveDialogOpen,
    setRepackConfirm,
    setReturnToStockBale,
    setSearchTerm,
    setSelectedIds,
    setShowExportDialog,
    setStatusFilter,
    setSupervisorPassword,
    setSupervisorUsername,
    setWeightEditBale,
    showExportDialog,
    statusFilter,
    supervisorPassword,
    supervisorUsername,
    toast,
    updateProductName,
    updateStatus,
    weightEditBale,
    wrapAdminAction,
  };
}
