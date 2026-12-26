// Extracted from ./usePosPriceListDataModel.ts
import { saveErrorToast } from "@/lib/saveErrorToast";
import { useRecordChangeMutation } from "@/hooks/useRecordChangeMutation";
import { useCallback, useMemo } from "react";
import { queryClient, apiRequest } from "@/lib/queryClient";
import type { POSPriceListProps, PriceListRow } from "./types";
import type { usePosPriceListQueries } from "./usePosPriceListQueries";
import type { usePosPriceListFilters } from "./usePosPriceListFilters";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { posCatalog, posText } from "@/i18n/catalog/pos";

export function usePosPriceListDerived(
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
  }: Pick<
    ReturnType<typeof usePosPriceListQueries>,
    | "mastersData"
    | "isAllMode"
    | "mastersLoading"
    | "priceListLoading"
    | "mastersError"
    | "priceListError"
    | "mastersErrorObj"
    | "priceListErrorObj"
    | "canEditPrices"
    | "priceList"
    | "locations"
    | "lastSavedRef"
  > &
    Pick<
      ReturnType<typeof usePosPriceListFilters>,
      | "hiddenLocations"
      | "showZeroQty"
      | "showUnpriced"
      | "search"
      | "hiddenUnpricedGroups"
      | "groupFilter"
      | "hideZeroQty"
      | "selectedLocationId"
      | "recordChanges"
      | "toast"
      | "editingItemRef"
      | "setEditingItem"
    >,
  posUser: { posUser: POSPriceListProps["posUser"] }["posUser"]
) {
  const { t } = useModuleTranslation(posCatalog);

  const masters = useMemo(() => mastersData?.masters ?? [], [mastersData?.masters]);
  const masterItems = useMemo(() => mastersData?.items ?? [], [mastersData?.items]);

  // ── Merged state ────────────────────────────────────────────────────────────
  const isLoading = isAllMode ? mastersLoading : priceListLoading;
  const isError = isAllMode ? mastersError : priceListError;
  const error = isAllMode ? mastersErrorObj : priceListErrorObj;

  const visibleMasters = useMemo(() => {
    if (!isAllMode) return masters;
    return masters.filter((m) => !hiddenLocations.has(m.id));
  }, [isAllMode, masters, hiddenLocations]);

  const locationPricedList = useMemo<PriceListRow[]>(() => {
    if (isAllMode) return masterItems;
    if (!posUser || canEditPrices) return priceList;
    return priceList.filter((item) => {
      // Keep the usual POS view limited to stocked items with a custom price.
      if (item.hasCustomPrice && item.sellingPrice !== null && parseFloat(item.quantity) > 0) {
        return true;
      }
      // "Show 0 Qty" also exposes priced items with no stock at this location.
      // The base-price fallback is valid here; unpriced items remain hidden.
      return showZeroQty && Number(item.quantity) === 0 && item.sellingPrice !== null && Number(item.sellingPrice) > 0;
    });
  }, [priceList, masterItems, posUser, isAllMode, showZeroQty, canEditPrices]);

  const stockGroups = useMemo(() => {
    const groups = new Set<string>();
    locationPricedList.forEach((item) => {
      if (item.stockGroupName) groups.add(item.stockGroupName);
    });
    return Array.from(groups).sort();
  }, [locationPricedList]);

  const isItemUnpriced = useCallback(
    (item: PriceListRow): boolean => {
      if (isAllMode) {
        const hasBase = item.baseSellingPrice && parseFloat(item.baseSellingPrice) > 0;
        if (hasBase) return false; // base price covers all locations
        const masterPrices = "masterPrices" in item ? item.masterPrices : undefined;
        const allMasterPrices = masterPrices ? Object.values(masterPrices) : [];
        if (allMasterPrices.length === 0) return true;
        const allHavePrice = allMasterPrices.every((p) => p && parseFloat(p) > 0);
        return !allHavePrice; // unpriced until every location has a price
      }
      const sellingPrice = "sellingPrice" in item ? item.sellingPrice : undefined;
      return !sellingPrice || parseFloat(sellingPrice) === 0;
    },
    [isAllMode]
  );

  const unpricedCount = useMemo(
    () => locationPricedList.filter(isItemUnpriced).length,
    [locationPricedList, isItemUnpriced]
  );

  // Groups that have at least one unpriced item, with their counts — used for the chip picker
  const unpricedByGroup = useMemo<{ name: string; count: number }[]>(() => {
    if (!showUnpriced) return [];
    const map = new Map<string, number>();
    for (const item of locationPricedList) {
      if (!isItemUnpriced(item)) continue;
      const g = item.stockGroupName || "(No Group)";
      map.set(g, (map.get(g) || 0) + 1);
    }
    return Array.from(map.entries())
      .map(([name, count]) => ({ name, count }))
      .sort((a, b) => a.name.localeCompare(b.name));
  }, [showUnpriced, locationPricedList, isItemUnpriced]);

  const itemQty = useCallback(
    (item: PriceListRow): number => {
      const rawQty = isAllMode ? item.totalQuantity : item.quantity;
      const parsed = Number(rawQty ?? 0);
      return Number.isFinite(parsed) ? parsed : 0;
    },
    [isAllMode]
  );

  const zeroQtyCount = useMemo(() => {
    if (posUser && !isAllMode && !canEditPrices) {
      // Count the additional zero-stock, priced rows even before they are shown.
      return priceList.filter(
        (item) => Number(item.quantity) === 0 && item.sellingPrice !== null && Number(item.sellingPrice) > 0
      ).length;
    }
    return locationPricedList.filter((item) => itemQty(item) === 0).length;
  }, [itemQty, locationPricedList, priceList, posUser, isAllMode, canEditPrices]);

  const filteredItems = useMemo(() => {
    const q = search.trim().toLowerCase();
    return locationPricedList.filter((item) => {
      const matchesSearch =
        !q ||
        item.name.toLowerCase().includes(q) ||
        (item.code && item.code.toLowerCase().includes(q)) ||
        (item.stockGroupName && item.stockGroupName.toLowerCase().includes(q));
      const matchesGroup = showUnpriced
        ? !hiddenUnpricedGroups.has(item.stockGroupName || "(No Group)")
        : groupFilter === "all" || item.stockGroupName === groupFilter;
      const matchesUnpriced = !showUnpriced || isItemUnpriced(item);
      const matchesQty = !hideZeroQty || itemQty(item) !== 0;
      return matchesSearch && matchesGroup && matchesUnpriced && matchesQty;
    });
  }, [
    search,
    locationPricedList,
    showUnpriced,
    hiddenUnpricedGroups,
    groupFilter,
    isItemUnpriced,
    hideZeroQty,
    itemQty,
  ]);

  const selectedLocation = locations.find((l) => l.id === selectedLocationId);

  const updatePriceMutation = useRecordChangeMutation({
    mutationFn: async ({
      stockItemId,
      locationId,
      sellingPrice,
    }: {
      stockItemId: number;
      locationId: number;
      sellingPrice: string;
    }) => {
      if (!canEditPrices) throw new Error(recordChanges.reason ?? posText("pos.priceEditingIsDisabled"));
      const res = await apiRequest("POST", `/api/stock-items/${stockItemId}/location-prices`, {
        locationId,
        sellingPrice,
      });
      if (!res.ok) {
        const body = await res.json().catch(() => ({ message: posText("pos.failedToUpdatePrice") }));
        throw new Error(body.message || posText("pos.failedToUpdatePrice"));
      }
      return res.json();
    },
    onSuccess: () => {
      if (isAllMode) {
        void queryClient.invalidateQueries({ queryKey: ["/api/pos/price-list-by-masters"] });
      } else {
        void queryClient.invalidateQueries({ queryKey: ["/api/pos/price-list", selectedLocationId] });
      }
      toast({ title: t("pos.usePosPriceListDerived.priceUpdated") });
      const current = editingItemRef.current;
      const lastSaved = lastSavedRef.current;
      if (
        current &&
        lastSaved &&
        current.stockItemId === lastSaved.stockItemId &&
        current.locationId === lastSaved.locationId
      ) {
        setEditingItem(null);
      }
      lastSavedRef.current = null;
    },
    onError: saveErrorToast(toast, { title: t("pos.usePosPriceListDerived.updateFailed") }),
  });
  return {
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
  };
}
