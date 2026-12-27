// Extracted from ./FactoryLocationInventoryModel.tsx to keep that module under the source-size cap.
import { useCallback, useMemo } from "react";
import { useEscapeBack } from "@/hooks/use-escape-back";
import type { CategoryGroup, Location } from "./types";
import { applySortProducts, isSpecialFactoryCategory } from "./utils";
import { productMatchesSearch } from "@shared/factoryProductSearch";
import { groupInventoryByCategory, toProformaSelection } from "./inventoryModelHelpers";
import { useFactoryLocationInventoryState } from "./useFactoryLocationInventoryState";
import { useFactoryLocationInventoryEditModeEffects } from "./useFactoryLocationInventoryEditModeEffects";
import { useFactoryLocationInventoryProformaMutations } from "./useFactoryLocationInventoryProformaMutations";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryStockCatalog } from "@/i18n/catalog/factory-stock";

/** No category chosen means every category. */
function isInCategories(category: string | null | undefined, chosen: readonly string[], uncategorized: string) {
  return chosen.length === 0 || chosen.includes(category ?? uncategorized);
}

export function useFactoryLocationInventoryActions({
  activeInventoryData,
  categoryFilter,
  editModeInitialized,
  editProformaLines,
  editingProformaId,
  hideZeroAvailable,
  inventoryData,
  inventoryLoading,
  isSilentAutoSaveRef,
  locationSearch,
  locations,
  modeApiRequest,
  navigate,
  prodSortDir,
  prodSortField,
  productSearch,
  proformaMode,
  recordChanges,
  selectedLocation,
  selections,
  setCategoryFilter,
  setDeleteDialogOpen,
  setDeleteProduct,
  setEditModeInitialized,
  setEditProformaLines,
  setEditingProformaId,
  setLocationSearch,
  setProductSearch,
  setProformaDestination,
  setProformaMode,
  setProformaName,
  setRenameDialogOpen,
  setRenameInput,
  setRenamingLocation,
  setSavedProformaId,
  setSelectedCustomerId,
  setSelectedLocation,
  setSelections,
  setShowSelectedOnly,
  showSelectedOnly,
  showZeroStock,
  toast,
}: Pick<
  Awaited<ReturnType<typeof useFactoryLocationInventoryState>>,
  | "activeInventoryData"
  | "categoryFilter"
  | "editModeInitialized"
  | "editProformaLines"
  | "editingProformaId"
  | "hideZeroAvailable"
  | "inventoryData"
  | "inventoryLoading"
  | "isSilentAutoSaveRef"
  | "locationSearch"
  | "locations"
  | "modeApiRequest"
  | "navigate"
  | "prodSortDir"
  | "prodSortField"
  | "productSearch"
  | "proformaMode"
  | "recordChanges"
  | "selectedLocation"
  | "selections"
  | "setCategoryFilter"
  | "setDeleteDialogOpen"
  | "setDeleteProduct"
  | "setEditModeInitialized"
  | "setEditProformaLines"
  | "setEditingProformaId"
  | "setLocationSearch"
  | "setProductSearch"
  | "setProformaDestination"
  | "setProformaMode"
  | "setProformaName"
  | "setRenameDialogOpen"
  | "setRenameInput"
  | "setRenamingLocation"
  | "setSavedProformaId"
  | "setSelectedCustomerId"
  | "setSelectedLocation"
  | "setSelections"
  | "setShowSelectedOnly"
  | "showSelectedOnly"
  | "showZeroStock"
  | "toast"
>) {
  const { bulkCreateMutation, replaceLinesMutation, removeBalesMutation, renameLocationMutation } =
    useFactoryLocationInventoryProformaMutations({
      isSilentAutoSaveRef,
      modeApiRequest,
      navigate,
      recordChanges,
      selectedLocation,
      setDeleteDialogOpen,
      setDeleteProduct,
      setRenameDialogOpen,
      setSavedProformaId,
      setSelectedLocation,
      toast,
    });

  const openRenameDialog = (loc: Location, e?: { stopPropagation: () => void }) => {
    e?.stopPropagation();
    setRenamingLocation(loc);
    setRenameInput(loc.name);
    setRenameDialogOpen(true);
  };

  useFactoryLocationInventoryEditModeEffects({
    editModeInitialized,
    editProformaLines,
    editingProformaId,
    inventoryData,
    inventoryLoading,
    selectedLocation,
    setEditModeInitialized,
    setEditProformaLines,
    setEditingProformaId,
    setProformaDestination,
    setProformaMode,
    setProformaName,
    setSelectedCustomerId,
    setSelections,
  });

  const categoryGroups: CategoryGroup[] = groupInventoryByCategory(activeInventoryData);

  const sortedLocations = [...locations].sort((a, b) => a.name.localeCompare(b.name));
  const filteredLocations = sortedLocations.filter((l) => l.name.toLowerCase().includes(locationSearch.toLowerCase()));

  const { t } = useModuleTranslation(factoryStockCatalog);
  const filteredProducts = useMemo(() => {
    return applySortProducts(
      activeInventoryData.filter((p) => {
        const matchesSearch = productMatchesSearch(
          { name: p.productName, nameAr: p.productNameAr, articleCode: p.articleCode },
          productSearch
        );
        const matchesCat = isInCategories(p.category, categoryFilter, t("factory-stock.uncategorized"));
        const hideZero = proformaMode ? hideZeroAvailable : !showZeroStock;
        if (hideZero && p.baleCount - (p.loadingCount ?? 0) <= 0) return false;
        if (proformaMode && showSelectedOnly) return matchesSearch && matchesCat && selections.has(p.productId);
        return matchesSearch && matchesCat;
      }),
      prodSortField,
      prodSortDir
    );
  }, [
    activeInventoryData,
    productSearch,
    categoryFilter,
    prodSortField,
    prodSortDir,
    proformaMode,
    hideZeroAvailable,
    showZeroStock,
    showSelectedOnly,
    selections,
    t,
  ]);

  const regularProducts = filteredProducts.filter((p) => !isSpecialFactoryCategory(p.category || ""));
  const specialProducts = filteredProducts.filter((p) => isSpecialFactoryCategory(p.category || ""));

  const handleLocationClick = (location: Location) => {
    setSelectedLocation(location);
    setProductSearch("");
    setCategoryFilter([]);
  };

  const handleBackToLocations = () => {
    setSelectedLocation(null);
    setLocationSearch("");
    setProductSearch("");
    setCategoryFilter([]);
    setProformaMode(false);
    setSelections(new Map());
  };

  useEscapeBack(selectedLocation ? handleBackToLocations : null, { priority: "layer" });

  const toggleProformaMode = useCallback(() => {
    if (proformaMode) {
      setProformaMode(false);
      setSelections(new Map());
      setShowSelectedOnly(false);
    } else {
      setProformaMode(true);
    }
  }, [proformaMode, setProformaMode, setSelections, setShowSelectedOnly]);

  const selectAllVisible = useCallback(() => {
    setSelections((prev) => {
      const next = new Map(prev);
      filteredProducts.forEach((prod) => {
        if (!next.has(prod.productId)) next.set(prod.productId, toProformaSelection(prod));
      });
      return next;
    });
  }, [filteredProducts, setSelections]);
  return {
    bulkCreateMutation,
    categoryGroups,
    filteredLocations,
    filteredProducts,
    handleBackToLocations,
    handleLocationClick,
    openRenameDialog,
    regularProducts,
    removeBalesMutation,
    renameLocationMutation,
    replaceLinesMutation,
    selectAllVisible,
    specialProducts,
    toggleProformaMode,
  };
}
