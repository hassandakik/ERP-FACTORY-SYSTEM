// Extracted from ./usePosPriceListModel.ts: queries and price edits for usePosPriceListModel.
import type { POSPriceListProps, PriceListRow } from "./types";
import { usePosPriceListDataModelPart1 } from "./usePosPriceListDataModelPart1";
import { usePosPriceListDataModelPart2 } from "./usePosPriceListDataModelPart2";
import { usePosPriceListDataModelPart3 } from "./usePosPriceListDataModelPart3";

export function usePosPriceListDataModel({ posUser }: { posUser: POSPriceListProps["posUser"] }) {
  const step1Result = usePosPriceListDataModelPart1();
  const {
    formatAmount,
    toast,
    recordChanges,
    selectedLocationId,
    setSelectedLocationId,
    search,
    setSearch,
    groupFilter,
    setGroupFilter,
    salesPeriod,
    setSalesPeriod,
    editingItem,
    setEditingItem,
    showUnpriced,
    setShowUnpriced,
    hideZeroQty,
    setHideZeroQty,
    showZeroQty,
    setShowZeroQty,
    hiddenUnpricedGroups,
    setHiddenUnpricedGroups,
    hiddenLocations,
    setHiddenLocations,
    inputRef,
    editingItemRef,
  } = step1Result;
  const step2Result = usePosPriceListDataModelPart2(
    { editingItem, recordChanges, selectedLocationId, setSelectedLocationId, salesPeriod },
    posUser
  );
  const {
    lastSavedRef,
    skipBlurSaveRef,
    currentUser,
    isPrivileged,
    canEdit,
    canEditPrices,
    locations,
    locationsLoading,
    isAllMode,
    priceList,
    priceListLoading,
    priceListError,
    priceListErrorObj,
    mastersData,
    mastersLoading,
    mastersError,
    mastersErrorObj,
  } = step2Result;

  const step3Result = usePosPriceListDataModelPart3(
    {
      mastersData,
      isAllMode,
      mastersLoading,
      priceListLoading,
      mastersError,
      priceListError,
      mastersErrorObj,
      priceListErrorObj,
      canEditPrices,
      priceList,
      locations,
      lastSavedRef,
      hiddenLocations,
      showZeroQty,
      showUnpriced,
      search,
      hiddenUnpricedGroups,
      groupFilter,
      hideZeroQty,
      selectedLocationId,
      recordChanges,
      toast,
      editingItemRef,
      setEditingItem,
    },
    posUser
  );
  const {
    masters,
    masterItems,
    isLoading,
    isError,
    error,
    visibleMasters,
    locationPricedList,
    stockGroups,
    isItemUnpriced,
    unpricedCount,
    unpricedByGroup,
    zeroQtyCount,
    filteredItems,
    selectedLocation,
    updatePriceMutation,
  } = step3Result;

  const startEdit = (stockItemId: number, locationId: number, currentPrice: string | null | undefined) => {
    if (!canEditPrices) return;
    lastSavedRef.current = null; // prevent onSuccess from clearing a re-opened edit
    const hasValue = currentPrice && parseFloat(currentPrice) > 0;
    setEditingItem({ stockItemId, locationId, value: hasValue ? currentPrice : "" });
  };

  /** Price shown for an item in a given master column (falls back to the base price). */
  const masterPriceFor = (item: PriceListRow, locationId: number): string | null =>
    item.masterPrices?.[locationId] ?? item.baseSellingPrice ?? null;

  const editCell = (stockItemId: number, locationId: number, price: string | null | undefined) => {
    const hasValue = price && parseFloat(price) > 0;
    setEditingItem({ stockItemId, locationId, value: hasValue ? price : "" });
  };

  const navigateEdit = (direction: "up" | "down") => {
    const current = editingItemRef.current;
    if (!current) return;
    const items = filteredItems;
    const idx = items.findIndex((i) => i.stockItemId === current.stockItemId);
    if (idx === -1) return;
    const nextIdx = direction === "up" ? idx - 1 : idx + 1;
    if (nextIdx < 0 || nextIdx >= items.length) return;
    const nextItem = items[nextIdx];
    const nextPrice = isAllMode ? masterPriceFor(nextItem, current.locationId) : nextItem.sellingPrice;
    editCell(nextItem.stockItemId, current.locationId, nextPrice);
  };

  const navigateHorizontal = (direction: "left" | "right") => {
    const current = editingItemRef.current;
    if (!current) return;
    if (!isAllMode) {
      // Single-location mode: left/right behaves like up/down
      navigateEdit(direction === "left" ? "up" : "down");
      return;
    }
    const items = filteredItems;
    const idx = items.findIndex((i) => i.stockItemId === current.stockItemId);
    if (idx === -1) return;
    const masterIdx = visibleMasters.findIndex((m) => m.id === current.locationId);
    if (masterIdx === -1) return;
    if (direction === "left") {
      if (masterIdx > 0) {
        const prevMaster = visibleMasters[masterIdx - 1];
        editCell(current.stockItemId, prevMaster.id, masterPriceFor(items[idx], prevMaster.id));
      } else if (idx > 0) {
        const prevItem = items[idx - 1];
        const lastMaster = visibleMasters[visibleMasters.length - 1];
        editCell(prevItem.stockItemId, lastMaster.id, masterPriceFor(prevItem, lastMaster.id));
      } else {
        return;
      }
    } else {
      // direction === "right"
      if (masterIdx < visibleMasters.length - 1) {
        const nextMaster = visibleMasters[masterIdx + 1];
        editCell(current.stockItemId, nextMaster.id, masterPriceFor(items[idx], nextMaster.id));
      } else if (idx < items.length - 1) {
        const nextItem = items[idx + 1];
        const firstMaster = visibleMasters[0];
        editCell(nextItem.stockItemId, firstMaster.id, masterPriceFor(nextItem, firstMaster.id));
      } else {
        return;
      }
    }
  };

  return {
    formatAmount,
    toast,
    recordChanges,
    selectedLocationId,
    setSelectedLocationId,
    search,
    setSearch,
    groupFilter,
    setGroupFilter,
    salesPeriod,
    setSalesPeriod,
    editingItem,
    setEditingItem,
    showUnpriced,
    setShowUnpriced,
    hideZeroQty,
    setHideZeroQty,
    showZeroQty,
    setShowZeroQty,
    hiddenUnpricedGroups,
    setHiddenUnpricedGroups,
    hiddenLocations,
    setHiddenLocations,
    inputRef,
    editingItemRef,
    lastSavedRef,
    skipBlurSaveRef,
    currentUser,
    isPrivileged,
    canEdit,
    canEditPrices,
    locations,
    locationsLoading,
    isAllMode,
    masters,
    masterItems,
    isLoading,
    isError,
    error,
    visibleMasters,
    locationPricedList,
    stockGroups,
    isItemUnpriced,
    unpricedCount,
    unpricedByGroup,
    zeroQtyCount,
    filteredItems,
    selectedLocation,
    updatePriceMutation,
    startEdit,
    masterPriceFor,
    navigateEdit,
    navigateHorizontal,
  };
}
