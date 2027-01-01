import type { RequestDelegate } from "@/lib/factoryApiHelpers";
import type { BaleRow } from "@/pages/factory/baleshistory/useBalesHistoryModelTypes";
// Extracted from ./useBalesHistoryModel.tsx to keep that module under the source-size cap.
import { useQuery } from "@tanstack/react-query";
import { useSaveAction } from "@/hooks/use-save-action";
import { refreshLists } from "@/lib/refreshGroups";
import { companyQueryKey } from "@/lib/companyQueryScope";
import { useBalesHistoryUiState } from "./useBalesHistoryUiState";
import { API } from "@/lib/api/endpoints";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryStockCatalog } from "@/i18n/catalog/factory-stock";
import { isHandledGlobally } from "@/lib/saveErrorToast";

/** Bale list and loading-list queries that change whenever a bale's status changes. */
function invalidateBaleStatusQueries() {
  refreshLists([
    [API.factory.bales.path],
    ["/api/factory/customer-orders/loading-list/priority-scan-configs"],
    ["/api/factory/customer-orders/loading-list"],
  ]);
}

export function useBalesHistoryDataModel() {
  const { t } = useModuleTranslation(factoryStockCatalog);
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
  } = balesHistoryUiState;

  // Extract flat items + pagination metadata from the paginated response.
  const balesData = balesResponse?.items ?? null;
  const serverTotalPages = balesResponse?.totalPages ?? 1;
  const serverTotal = balesResponse?.total ?? 0;

  const deleteBale = useSaveAction({
    mutationFn: async (id: number) => {
      if (!recordChanges.allowed) throw new Error(recordChanges.reason ?? "");
      return await modeApiRequest("DELETE", `/api/factory/bales/${id}`, {});
    },
    invalidate: [["/api/factory/location-inventory"], [API.factory.daybook.path]],
    success: t("factory-stock.baleDeleted"),
    onSaved: () => {
      invalidateBaleStatusQueries();
      setDeleteConfirm(null);
    },
    errorTitle: t("factory-stock.errorDeletingBale"),
    onFailed: (error) => {
      if (!isHandledGlobally(error)) setDeleteConfirm(null);
    },
  });

  const updateStatus = useSaveAction({
    mutationFn: async ({ id, status }: { id: number; status: string }) => {
      if (!recordChanges.allowed) throw new Error(recordChanges.reason ?? "");
      return await modeApiRequest("PATCH", `/api/factory/bales/${id}/status`, { status });
    },
    success: t("factory-stock.statusUpdated"),
    onSaved: () => {
      invalidateBaleStatusQueries();
    },
    errorTitle: t("factory-stock.errorUpdatingStatus"),
  });

  const bulkUpdateStatus = useSaveAction({
    mutationFn: async ({ ids, status }: { ids: number[]; status: string }) => {
      if (!recordChanges.allowed) throw new Error(recordChanges.reason ?? "");
      return await modeApiRequest("PATCH", "/api/factory/bales/bulk-status", { ids, status });
    },
    success: t("factory-stock.bulkStatusUpdated"),
    onSaved: () => {
      invalidateBaleStatusQueries();
      setSelectedIds(new Set());
      setBulkStatus("");
    },
    errorTitle: t("factory-stock.errorUpdatingStatus"),
  });

  const updateProductName = useSaveAction({
    mutationFn: async ({ id, name }: { id: number; name: string }) => {
      if (!recordChanges.allowed) throw new Error(recordChanges.reason ?? "");
      return await modeApiRequest("PATCH", `/api/factory/bales/${id}/product-name`, { name });
    },
    invalidate: [[API.factory.bales.path], [API.factory.baleProducts.path]],
    success: t("factory-stock.productNameUpdated"),
    onSaved: () => {
      setEditingNameId(null);
    },
    errorTitle: t("factory-stock.errorUpdatingName"),
  });

  const { data: returnToStockOrderInfo, isLoading: orderInfoLoading } = useQuery({
    queryKey: companyQueryKey(API.factory.bales.path, selectedCompany?.id, returnToStockBale?.bale?.id, "order-info"),
    queryFn: createQueryFn({ returnToStockBale, modeApiRequest }),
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

function createQueryFn({
  returnToStockBale,
  modeApiRequest,
}: {
  returnToStockBale: BaleRow | null;
  modeApiRequest: RequestDelegate;
}) {
  return async () => {
    if (!returnToStockBale) return null;
    const res = await modeApiRequest("GET", `/api/factory/bales/${returnToStockBale.bale.id}/order-info`);
    return res.json();
  };
}
