import type { RequestDelegate } from "@/lib/factoryApiHelpers";
import { useRecordChangeMutation } from "@/hooks/useRecordChangeMutation";
import { useFactoryOperationalLocations } from "@/hooks/useFactoryOperationalLocations";
// Extracted from ./useFactoryProformasModel.ts to keep that module under the source-size cap.
import { useQuery } from "@tanstack/react-query";
import { keyStartsWith } from "@/lib/queryClient";
import { refreshLists } from "@/lib/refreshGroups";
import { companyQueryKey } from "@/lib/companyQueryScope";
import { useFactoryProformasUiState } from "./useFactoryProformasUiState";
import { API } from "@/lib/api/endpoints";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factorySalesCatalog, factorySalesText } from "@/i18n/catalog/factory-sales";
import { saveErrorToast } from "@/lib/saveErrorToast";

type NewProforma = { customerId: number; name: string; destination: string; isActive: boolean };
type WarehouseLocation = { id: number; name: string; code: string; active?: boolean; companyId?: number };

function createdLoadingDescription(data: { balesAdded?: number; order: { id: number } }) {
  const balesAdded = data.balesAdded ?? 0;
  return factorySalesText("factory-sales.loadingCreatedBalesAdded", {
    count: Number(balesAdded),
    id: String(data.order.id),
    balesAdded: String(balesAdded),
  });
}

export function useFactoryProformasDataModel() {
  const { t } = useModuleTranslation(factorySalesCatalog);
  const factoryProformasUiState = useFactoryProformasUiState();
  const {
    selectedCompany,
    toast,
    formatAmount,
    modeApiRequest,
    navigate,
    selectedCustomerId,
    setSelectedCustomerId,
    expandedProformaIds,
    setExpandedProformaIds,
    isCreateOpen,
    setIsCreateOpen,
    newProformaName,
    setNewProformaName,
    newDestination,
    setNewDestination,
    isAddLineOpen,
    setIsAddLineOpen,
    addLineProformaId,
    setAddLineProformaId,
    newLine,
    setNewLine,
    editingLine,
    setEditingLine,
    editLineValues,
    setEditLineValues,
    pendingDelete,
    setPendingDelete,
    inlineQtyLineId,
    setInlineQtyLineId,
    inlineQtyValue,
    setInlineQtyValue,
    renamingProforma,
    setRenamingProforma,
    destinationProforma,
    setDestinationProforma,
    destinationValue,
    setDestinationValue,
    renameValue,
    setRenameValue,
    addLineMode,
    setAddLineMode,
    catalogSearch,
    setCatalogSearch,
    catalogSelectedItem,
    setCatalogSelectedItem,
    createLoadingProforma,
    setCreateLoadingProforma,
    createLoadingLocationId,
    setCreateLoadingLocationId,
    transferProforma,
    setTransferProforma,
    transferTargetCustomerId,
    setTransferTargetCustomerId,
    showInactive,
    setShowInactive,
    proformaSearch,
    setProformaSearch,
    isExcelImportOpen,
    setIsExcelImportOpen,
    excelImportName,
    setExcelImportName,
    excelImportDestination,
    setExcelImportDestination,
    excelImportLines,
    setExcelImportLines,
    excelImportErrors,
    setExcelImportErrors,
    excelImportLoading,
    setExcelImportLoading,
    excelFileInputRef,
    customerId,
    hideProformaPrice,
    recordChanges,
    canEdit,
    customers,
    customersLoading,
    proformas,
    proformasLoading,
    expandedProformaStateById,
    invalidateCustomerProformas,
    allStockItems,
  } = factoryProformasUiState;

  // The customer may have different agreed prices at each destination.
  const addLineDestination = proformas.find((p) => p.id === addLineProformaId)?.destination;
  const { data: customerPriceList = [] } = useQuery<{ article_code: string; price_per_bale: string }[]>({
    queryKey: companyQueryKey("/api/factory/customer-price-lists", selectedCompany?.id, customerId, addLineDestination),
    queryFn: async () => {
      const response = await modeApiRequest(
        "GET",
        `/api/factory/customer-price-lists/${customerId}?destination=${encodeURIComponent(addLineDestination || "")}`
      );
      return response.json();
    },
    enabled: !!customerId && isAddLineOpen && !!addLineDestination && Boolean(selectedCompany?.id),
  });

  const priceListMap = Object.fromEntries(customerPriceList.map((p) => [p.article_code, p.price_per_bale]));

  const { data: warehouseLocations } = useQuery<WarehouseLocation[]>({
    queryKey: companyQueryKey(API.locations.list.path, selectedCompany?.id),
    enabled: !!createLoadingProforma && Boolean(selectedCompany?.id),
  });

  const { options: locations } = useFactoryOperationalLocations(
    warehouseLocations,
    createLoadingLocationId,
    setCreateLoadingLocationId,
    !!createLoadingProforma
  );

  const createLoadingMutation = useRecordChangeMutation({
    mutationFn: createLoadingRequest({ modeApiRequest }),
    onSuccess: (data) => {
      toast({ title: t("factory-sales.pendingLoadingCreated"), description: createdLoadingDescription(data) });
      refreshLists([{ predicate: keyStartsWith(API.factory.customerOrders.path) }]);
      setCreateLoadingProforma(null);
      setCreateLoadingLocationId("");
      navigate("/factory/sales/loadings");
    },
    onError: saveErrorToast(toast, { title: t("factory-sales.saveFailed") }),
  });

  const createProformaMutation = useRecordChangeMutation({
    mutationFn: async (data: NewProforma) => await modeApiRequest("POST", "/api/factory/customer-proformas", data),
    onSuccess: () => {
      toast({ title: t("factory-sales.created"), description: t("factory-sales.proformaCreatedSuccessfully") });
      void invalidateCustomerProformas();
      setIsCreateOpen(false);
      setNewProformaName("");
      setNewDestination("");
    },
    onError: saveErrorToast(toast, { title: t("factory-sales.saveFailed") }),
  });
  return {
    addLineMode,
    addLineProformaId,
    allStockItems,
    canEdit,
    catalogSearch,
    catalogSelectedItem,
    createLoadingLocationId,
    createLoadingMutation,
    createLoadingProforma,
    createProformaMutation,
    customerId,
    customers,
    customersLoading,
    destinationProforma,
    destinationValue,
    editLineValues,
    editingLine,
    excelFileInputRef,
    excelImportDestination,
    excelImportErrors,
    excelImportLines,
    excelImportLoading,
    excelImportName,
    expandedProformaIds,
    expandedProformaStateById,
    formatAmount,
    hideProformaPrice,
    inlineQtyLineId,
    inlineQtyValue,
    invalidateCustomerProformas,
    isAddLineOpen,
    isCreateOpen,
    isExcelImportOpen,
    locations,
    modeApiRequest,
    navigate,
    newDestination,
    newLine,
    newProformaName,
    pendingDelete,
    priceListMap,
    proformaSearch,
    proformas,
    proformasLoading,
    recordChanges,
    renameValue,
    renamingProforma,
    selectedCustomerId,
    setAddLineMode,
    setAddLineProformaId,
    setCatalogSearch,
    setCatalogSelectedItem,
    setCreateLoadingLocationId,
    setCreateLoadingProforma,
    setDestinationProforma,
    setDestinationValue,
    setEditLineValues,
    setEditingLine,
    setExcelImportDestination,
    setExcelImportErrors,
    setExcelImportLines,
    setExcelImportLoading,
    setExcelImportName,
    setExpandedProformaIds,
    setInlineQtyLineId,
    setInlineQtyValue,
    setIsAddLineOpen,
    setIsCreateOpen,
    setIsExcelImportOpen,
    setNewDestination,
    setNewLine,
    setNewProformaName,
    setPendingDelete,
    setProformaSearch,
    setRenameValue,
    setRenamingProforma,
    setSelectedCustomerId,
    setShowInactive,
    setTransferProforma,
    setTransferTargetCustomerId,
    showInactive,
    toast,
    transferProforma,
    transferTargetCustomerId,
  };
}

function createLoadingRequest({ modeApiRequest }: { modeApiRequest: RequestDelegate }) {
  return async ({ proformaId, locationId }: { proformaId: number; locationId: string }) => {
    const res = await modeApiRequest("POST", `/api/factory/customer-proformas/${proformaId}/create-loading`, {
      locationId: parseInt(locationId),
    });
    return res.json();
  };
}
