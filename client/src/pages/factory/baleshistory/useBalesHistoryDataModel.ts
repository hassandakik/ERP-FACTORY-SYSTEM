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
    balesResponse,
    modeApiRequest,
    recordChanges,
    returnToStockBale,
    selectedCompany,
    setBulkStatus,
    setDeleteConfirm,
    setEditingNameId,
    setSelectedIds,
    toast,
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
      queryClient.invalidateQueries({ queryKey: [API.factory.bales.path] });
      queryClient.invalidateQueries({ queryKey: ["/api/factory/customer-orders/loading-list/priority-scan-configs"] });
      queryClient.invalidateQueries({ queryKey: ["/api/factory/customer-orders/loading-list"] });
      queryClient.invalidateQueries({ queryKey: ["/api/factory/location-inventory"] });
      queryClient.invalidateQueries({ queryKey: [API.factory.daybook.path] });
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
      queryClient.invalidateQueries({ queryKey: [API.factory.bales.path] });
      queryClient.invalidateQueries({ queryKey: ["/api/factory/customer-orders/loading-list/priority-scan-configs"] });
      queryClient.invalidateQueries({ queryKey: ["/api/factory/customer-orders/loading-list"] });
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
      queryClient.invalidateQueries({ queryKey: [API.factory.bales.path] });
      queryClient.invalidateQueries({ queryKey: ["/api/factory/customer-orders/loading-list/priority-scan-configs"] });
      queryClient.invalidateQueries({ queryKey: ["/api/factory/customer-orders/loading-list"] });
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
      queryClient.invalidateQueries({ queryKey: [API.factory.bales.path] });
      queryClient.invalidateQueries({ queryKey: [API.factory.baleProducts.path] });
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
    ...balesHistoryUiState,
    balesData,
    bulkUpdateStatus,
    deleteBale,
    orderInfoLoading,
    returnToStockOrderInfo,
    serverTotal,
    serverTotalPages,
    updateProductName,
    updateStatus,
  };
}
