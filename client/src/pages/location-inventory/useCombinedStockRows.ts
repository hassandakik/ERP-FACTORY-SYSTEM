import { financialErpStockRowValue } from "@shared/financialErpStockValue";
import { searchAny } from "@shared/searchNormalization";
import { useMemo } from "react";
import type { CombinedStockRow, InventoryItem } from "./locationInventoryTypes";
import { locationInventoryText } from "@/i18n/catalog/location-inventory";

interface UseCombinedStockRowsParams {
  showZeroStock?: boolean;
  allInventoryData: InventoryItem[];
  allStockGroupFilter: string;
  allStockCategoryFilter: string[];
  allStockLocationFilter: string[];
  allStockSearchTerm: string;
}

type CombinedStockAccumulator = Omit<CombinedStockRow, "avgCost">;

function newCombinedRow(item: InventoryItem): CombinedStockAccumulator {
  return {
    stockItemId: item.stockItemId,
    stockItemName: item.stockItemName || "",
    stockItemCode: item.stockItemCode || "",
    stockGroupId: item.stockGroupId ?? null,
    stockGroupName: item.stockGroupName || locationInventoryText("location-inventory.unassigned"),
    categoryId: item.categoryId ?? null,
    categoryName: item.categoryName ?? null,
    qtyByLocationName: {} as Record<string, number>,
    totalQty: 0,
    weightedCostSum: 0,
    totalValue: 0,
  };
}

type CombinedRowFilters = Required<Omit<UseCombinedStockRowsParams, "allInventoryData">>;

function matchesGroupFilter(row: CombinedStockRow, allStockGroupFilter: string) {
  if (allStockGroupFilter === "null") return row.stockGroupId === null;
  return String(row.stockGroupId) === allStockGroupFilter;
}

function matchesCombinedFilters(row: CombinedStockRow, filters: CombinedRowFilters) {
  const { showZeroStock, allStockGroupFilter, allStockCategoryFilter, allStockLocationFilter, allStockSearchTerm } =
    filters;
  if (allStockGroupFilter && !matchesGroupFilter(row, allStockGroupFilter)) return false;
  if (allStockCategoryFilter.length > 0) {
    const rowCatId = row.categoryId == null ? "none" : String(row.categoryId);
    if (!allStockCategoryFilter.includes(rowCatId)) return false;
  }
  if (allStockLocationFilter.length && !showZeroStock && !Object.values(row.qtyByLocationName).some(Boolean))
    return false;
  if (allStockSearchTerm) {
    return searchAny(allStockSearchTerm, row.stockItemName, row.stockItemCode);
  }
  return true;
}

export function useCombinedStockRows({
  showZeroStock = false,
  allInventoryData,
  allStockGroupFilter,
  allStockCategoryFilter,
  allStockLocationFilter,
  allStockSearchTerm,
}: UseCombinedStockRowsParams) {
  const allInventoryLocations = useMemo(() => {
    const locs = new Map<number, { id: number; name: string }>();
    allInventoryData.forEach((item) => {
      if (item.locationId && !locs.has(item.locationId))
        locs.set(item.locationId, { id: item.locationId, name: item.locationName || "" });
    });
    return [...locs.values()].sort((a, b) => a.name.localeCompare(b.name));
  }, [allInventoryData]);

  const allInventoryGroups = useMemo(() => buildAllInventoryGroups(allInventoryData), [allInventoryData]);

  const combinedStockRows = useMemo(() => {
    const itemMap = new Map<number, CombinedStockAccumulator>();
    const selected = new Set(allStockLocationFilter);
    allInventoryData.forEach((item) => {
      if (selected.size && !selected.has(item.locationName || "")) return;
      const qty = parseFloat(item.quantity || "0");
      if (!showZeroStock && qty === 0) return;
      let row = itemMap.get(item.stockItemId);
      if (!row) {
        row = newCombinedRow(item);
        itemMap.set(item.stockItemId, row);
      }
      const locName = item.locationName || "";
      row.qtyByLocationName[locName] = (row.qtyByLocationName[locName] || 0) + qty;
      row.totalQty += qty;
      const value = financialErpStockRowValue(qty, item.totalValue, item.excludedFromFinancialStock);
      // Net Position counts the saved value, including signed shortage cost.
      // Average rate is a display value, not the source of stock valuation.
      row.totalValue = value.plus(row.totalValue).toNumber();
      row.weightedCostSum = row.totalValue;
    });
    return [...itemMap.values()].map((row) => ({
      ...row,
      avgCost: row.totalQty > 0 ? row.weightedCostSum / row.totalQty : 0,
    }));
  }, [allInventoryData, showZeroStock, allStockLocationFilter]);

  const filteredCombinedRows = useMemo(() => {
    return combinedStockRows
      .filter((row) =>
        matchesCombinedFilters(row, {
          showZeroStock,
          allStockGroupFilter,
          allStockCategoryFilter,
          allStockLocationFilter,
          allStockSearchTerm,
        })
      )
      .sort(
        (a, b) => a.stockGroupName.localeCompare(b.stockGroupName) || a.stockItemName.localeCompare(b.stockItemName)
      );
  }, [
    combinedStockRows,
    showZeroStock,
    allStockGroupFilter,
    allStockCategoryFilter,
    allStockLocationFilter,
    allStockSearchTerm,
  ]);

  return { allInventoryLocations, allInventoryGroups, filteredCombinedRows };
}

function buildAllInventoryGroups(allInventoryData: InventoryItem[]) {
  const groups = new Map<string, { id: number | null; name: string }>();
  allInventoryData.forEach((item) => {
    const key = String(item.stockGroupId ?? "null");
    if (!groups.has(key))
      groups.set(key, {
        id: item.stockGroupId ?? null,
        name: item.stockGroupName || locationInventoryText("location-inventory.unassigned"),
      });
  });
  return [...groups.values()].sort((a, b) => a.name.localeCompare(b.name));
}
