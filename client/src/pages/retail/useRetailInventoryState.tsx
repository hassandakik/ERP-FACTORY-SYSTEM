// Extracted from ./RetailInventory.tsx to keep that module under the source-size cap.
import { useQuery } from "@tanstack/react-query";
import { useLocation, useRoute } from "wouter";
import { useCompany } from "@/contexts/CompanyContext";
import { useToast } from "@/hooks/use-toast";
import { useExistingRecordChangeAccess } from "@/hooks/useExistingRecordChangeAccess";
import type { RetailCatalogFilters } from "./RetailCatalogList";
import { RetailLabelPrintDialog } from "./retailLabels";
import { catalogQueryString, navigationQueryString } from "./retailCatalogQuery";
import { RetailLabelSelectionBar } from "./retailInventoryActions";
import { createRetailLabelSelection } from "./retailInventoryLabelSelection";
import { createRetailRecordActions } from "./retailInventoryRecordActions";
import { appendReceiptFilters } from "./RetailReceiptFilterFields";
import { useRetailInventoryFacets } from "./useRetailInventoryFacets";
import { useRetailInventoryViewState } from "./useRetailInventoryViewState";
import {
  type Brand,
  getJson,
  type Location,
  type RetailCatalogFacets,
  type RetailCatalogNavigation,
  type RetailCatalogPage,
  type RetailProduct,
} from "./retailInventoryTypes";
import { API } from "@/lib/api/endpoints";

/**
 * While a new filter loads, keep this company's current page mounted (cards and
 * photos stay in place; catalogPending already marks the grid as updating).
 */
function keepCompanyPage<T>(companyKey: unknown) {
  return (previous: T | undefined, previousQuery?: { queryKey: readonly unknown[] }) =>
    previousQuery?.queryKey[2] === companyKey ? previous : undefined;
}

function catalogPageParams(
  values: Parameters<typeof catalogQueryString>[0],
  receiptFilters: Parameters<typeof appendReceiptFilters>[1]
) {
  return appendReceiptFilters(new URLSearchParams(catalogQueryString(values)), receiptFilters).toString();
}

export function useRetailInventoryState() {
  const { selectedCompany } = useCompany();
  const [, navigate] = useLocation();
  // View Only and Create Only roles cannot edit, archive or import into existing products.
  const recordChanges = useExistingRecordChangeAccess();
  const [detailMatch, detailParams] = useRoute("/retail/products/:id");
  const retailEnabled = selectedCompany?.companyType === "retail";
  const companyKey = selectedCompany?.id ?? 0;
  const view = useRetailInventoryViewState(companyKey);
  const { search, debouncedSearch, color, size, locationId, categoryKey, expandedBrandKey, stockStatus } = view;
  const { showArchived, viewAll, photoStatus, priceStatus, sort, receiptFilters, page, selected } = view;
  const { setLocationId, setExpandedBrandKey, setCategoryKey, setColor, setSize, setPage } = view;
  const { toast } = useToast();
  const { data: brands = [] } = useQuery<Brand[]>({
    queryKey: ["retail-brands", companyKey],
    queryFn: () => getJson("/api/retail/brands"),
    enabled: retailEnabled,
  });
  const { data: locations = [], isLoading: locationsLoading } = useQuery<Location[]>({
    queryKey: ["retail-locations", companyKey],
    queryFn: () => getJson(API.locations.list.path),
    enabled: retailEnabled,
  });
  const {
    data: catalogFacets,
    isLoading: overviewLoading,
    isError: overviewFailed,
    refetch: refetchOverview,
  } = useQuery<RetailCatalogFacets>({
    queryKey: ["retail-catalog-facets", companyKey, "overview", showArchived],
    queryFn: ({ signal }) =>
      getJson(`/api/retail/catalog-facets?overview=1&archived=${showArchived ? "include" : "exclude"}`, signal),
    enabled: retailEnabled,
    staleTime: 60_000,
  });
  // The overview stays company-wide; dropdown choices follow the selected location.
  const { filterFacets, refetchFilters } = useRetailInventoryFacets(
    { companyKey, enabled: retailEnabled && !detailMatch, locationId, stockStatus, showArchived, receiptFilters },
    { expandedBrandKey, categoryKey, color, size, setExpandedBrandKey, setCategoryKey, setColor, setSize }
  );
  // Changing location drops old item attributes; changing stock/archive modes
  // clears any choices that no longer exist in the newly scoped inventory.
  const changeLocation = (id: string) => {
    if (id === locationId) return;
    setLocationId(id);
    setExpandedBrandKey(null);
    setCategoryKey(null);
    setColor("");
    setSize("");
    setPage(1);
  };
  // Legacy grouped browsing remains available to existing consumers; the new
  // inventory workspace always queries the flat, filtered catalog.
  const filterValues = { locationId, debouncedSearch, color, size, stockStatus, showArchived };
  const navigationParams = appendReceiptFilters(
    new URLSearchParams(navigationQueryString(filterValues)),
    receiptFilters
  ).toString();

  const {
    data: navigationData,
    isLoading: navigationLoading,
    isError: navigationFailed,
  } = useQuery<RetailCatalogNavigation>({
    queryKey: ["retail-catalog-navigation", companyKey, navigationParams],
    queryFn: () => getJson(`/api/retail/catalog-navigation?${navigationParams}`),
    enabled: retailEnabled && Boolean(locationId) && !viewAll,
  });
  const selectedLocation = locations.find((entry) => String(entry.id) === locationId);
  const selectedCategory = navigationData?.categories.find((entry) => entry.key === categoryKey);

  const catalogPageValues = {
    ...filterValues,
    page,
    sort,
    categoryKey,
    expandedBrandKey,
    photoStatus,
    priceStatus,
    headerFilters: view.headerFilters,
  };
  const catalogParams = catalogPageParams(catalogPageValues, receiptFilters);

  const {
    data: catalogPage,
    isLoading,
    isFetching,
    refetch: refetchCatalog,
    isError: catalogFailed,
  } = useQuery<RetailCatalogPage>({
    queryKey: ["retail-products", "page", companyKey, catalogParams],
    queryFn: ({ signal }) => getJson(`/api/retail/products-page?${catalogParams}`, signal),
    enabled: retailEnabled && !detailMatch,
    placeholderData: keepCompanyPage<RetailCatalogPage>(companyKey),
  });
  const catalogPending = isFetching || search.trim() !== debouncedSearch;
  const refreshInventory = () => {
    void refetchCatalog();
    void refetchOverview();
    void refetchFilters();
  };
  const products = catalogPage?.items ?? [];
  const categories = filterFacets?.categories ?? [];
  const colors = filterFacets?.colors ?? [];
  const sizes = filterFacets?.sizes ?? [];
  const productId = detailMatch ? Number(detailParams?.id) : 0;
  const { data: detailProduct, isError: detailFailed } = useQuery<RetailProduct>({
    queryKey: ["retail-product", companyKey, productId],
    queryFn: () => getJson(`/api/retail/products/${productId}`),
    enabled: retailEnabled && productId > 0,
  });

  const catalogFilters: RetailCatalogFilters = {
    color,
    size,
    locationId,
    stockStatus,
    showArchived,
    photoStatus,
    priceStatus,
    search: debouncedSearch,
  };
  const { labelItemFor, ...labelActions } = createRetailLabelSelection({
    products,
    detailProduct,
    detailMatch,
    locationId,
    catalogFilters,
    catalogPending,
    catalogParams,
    state: view,
    toast,
  });
  const { reprintProductLabels, toggleVariants, toggleVariant, selectAllMatching } = labelActions;
  const { openEditor, setProductActive, handleVariantAction } = createRetailRecordActions({
    recordChanges,
    companyRole: selectedCompany?.role,
    state: view,
    labelItemFor,
    toast,
  });
  const bulkBar = (
    <RetailLabelSelectionBar
      count={selected.size}
      printDisabled={view.bulkSelecting || search.trim() !== debouncedSearch}
      onClear={labelActions.clearSelection}
      onPrint={labelActions.printSelected}
    />
  );

  const actionDialogs = (
    <>
      <RetailLabelPrintDialog open={view.labelOpen} onOpenChange={view.setLabelOpen} items={view.labelItems} />
    </>
  );
  return {
    actionDialogs,
    companyKey,
    canManageLocations:
      recordChanges.allowed && ["Admin", "Owner", "Manager", "Developer"].includes(selectedCompany?.role ?? ""),
    catalogBaseParams: appendReceiptFilters(
      new URLSearchParams(catalogQueryString({ ...catalogPageValues, headerFilters: undefined })),
      receiptFilters
    ).toString(),
    ...extractCatalogFilters(view),
    brands,
    bulkBar,
    bulkSelecting: view.bulkSelecting,
    catalogFailed,
    catalogFilters,
    catalogPage,
    catalogPending,
    categories,
    filterFacets,
    overview: catalogFacets?.overview,
    overviewLoading,
    overviewFailed,
    refreshInventory,
    reprintProductLabels,
    sort,
    setSort: view.setSort,
    categoryKey,
    color,
    colors,
    detailFailed,
    detailMatch,
    detailProduct,
    editingProduct: view.editingProduct,
    editorOpen: view.editorOpen,
    expandedBrandKey,
    handleVariantAction,
    isLoading,
    locationId,
    locations,
    locationsLoading,
    navigate,
    navigationData,
    navigationFailed,
    navigationLoading,
    openEditor,
    page,
    photoStatus,
    products,
    recordChanges,
    retailEnabled,
    search,
    selectAllMatching,
    selected,
    selectedCategory,
    selectedLocation,
    setCategoryKey,
    setColor,
    setEditingProduct: view.setEditingProduct,
    setEditorOpen: view.setEditorOpen,
    setExpandedBrandKey,
    setLocationId: changeLocation,
    setPage,
    setPhotoStatus: view.setPhotoStatus,
    priceStatus,
    setPriceStatus: view.setPriceStatus,
    setProductActive,
    setSearch: view.setSearch,
    setSelected: view.setSelected,
    setShowArchived: view.setShowArchived,
    setSize,
    setStockStatus: view.setStockStatus,
    setSupplierImportOpen: view.setSupplierImportOpen,
    setViewAll: view.setViewAll,
    showArchived,
    size,
    sizes,
    stockStatus,
    supplierImportOpen: view.supplierImportOpen,
    toggleVariant,
    toggleVariants,
    viewAll,
  };
}

function extractCatalogFilters(view: ReturnType<typeof useRetailInventoryViewState>) {
  return {
    headerFilters: view.headerFilters,
    setHeaderFilters: view.setHeaderFilters,
    receiptFilters: view.receiptFilters,
    setReceiptFilters: view.setReceiptFilters,
  };
}
