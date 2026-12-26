// Extracted from ./usePosPriceListModel.ts: queries and price edits for usePosPriceListModel.
import type { POSPriceListProps, PriceListRow } from "./types";
import { usePosPriceListFilters } from "./usePosPriceListFilters";
import { usePosPriceListQueries } from "./usePosPriceListQueries";
import { usePosPriceListDerived } from "./usePosPriceListDerived";
import { defineLoadedTableColumns, useLoadedTableColumnMenus } from "@/hooks/useLoadedTableColumnMenus";
import { posText } from "@/i18n/catalog/pos";

const singleLocationColumns = defineLoadedTableColumns(
  ["item", "quantity"] as const,
  {
    get item() {
      return posText("pos.itemName");
    },
    get quantity() {
      return posText("pos.qtyInStock");
    },
  },
  { item: "text", quantity: "number" },
  {
    item: (row: PriceListRow) => row.name,
    quantity: (row: PriceListRow) => row.quantity ?? null,
  }
);

const allLocationColumns = defineLoadedTableColumns(
  ["item", "quantity"] as const,
  {
    get item() {
      return posText("pos.itemName");
    },
    get quantity() {
      return posText("pos.totalQty");
    },
  },
  { item: "text", quantity: "number" },
  {
    item: (row: PriceListRow) => row.name,
    quantity: (row: PriceListRow) => row.totalQuantity ?? null,
  }
);

export function usePosPriceListDataModel({ posUser }: { posUser: POSPriceListProps["posUser"] }) {
  const filters = usePosPriceListFilters();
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
  } = filters;
  const queries = usePosPriceListQueries(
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
  } = queries;

  const derived = usePosPriceListDerived(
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
  } = derived;
  const columnSourceItems = filteredItems;
  const columnHeaders = useLoadedTableColumnMenus(
    columnSourceItems,
    isAllMode ? allLocationColumns : singleLocationColumns,
    JSON.stringify([
      selectedLocationId,
      isAllMode,
      search,
      groupFilter,
      showUnpriced,
      hideZeroQty,
      [...hiddenUnpricedGroups].sort(),
    ]),
    "pos-price-list",
    () => setEditingItem(null)
  );
  const displayedItems = columnHeaders.filteredRows;

  const startEdit = (stockItemId: number, locationId: number, currentPrice: string | null | undefined) => {
    if (!canEditPrices) return;
    lastSavedRef.current = null; // prevent onSuccess from clearing a re-opened edit
    editCell(stockItemId, locationId, currentPrice);
  };

  /** Price shown for an item in a given master column (falls back to the base price). */
  const masterPriceFor = (item: PriceListRow, locationId: number): string | null =>
    item.masterPrices?.[locationId] ?? item.baseSellingPrice ?? null;

  const editCell = (stockItemId: number, locationId: number, price: string | null | undefined) => {
    const opened = price && parseFloat(price) > 0 ? price : "";
    setEditingItem({ stockItemId, locationId, value: opened, opened });
  };

  const navigateEdit = (direction: "up" | "down") => {
    const current = editingItemRef.current;
    if (!current) return;
    const items = displayedItems;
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
      const resolveDirectionLeftUpDown = () => (direction === "left" ? "up" : "down");
      navigateEdit(resolveDirectionLeftUpDown());
      return;
    }
    const items = displayedItems;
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
    filteredItems: displayedItems,
    columnSourceItems,
    columnHeaders,
    selectedLocation,
    updatePriceMutation,
    startEdit,
    masterPriceFor,
    navigateEdit,
    navigateHorizontal,
  };
}
