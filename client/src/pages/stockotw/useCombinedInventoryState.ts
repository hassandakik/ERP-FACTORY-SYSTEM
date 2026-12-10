// Extracted from ./CombinedInventory.tsx to keep that module under the source-size cap.
import { searchAny } from "@shared/searchNormalization";
import { useMemo } from "react";
import type { CombinedInventoryProps, InventoryRow, StockGroupSummary } from "./CombinedInventoryTypes";
import { useCombinedInventoryData } from "./useCombinedInventoryData";

export function useCombinedInventoryState({ headerActions }: CombinedInventoryProps = {}) {
  const combinedInventoryData = useCombinedInventoryData();
  const {
    search,
    setSearch,
    viewMode,
    setViewMode,
    selectedGroupId,
    setSelectedGroupId,
    includeZero,
    setIncludeZero,
    formatAmount,
    selectedCompany,
    toast,
    otwContainers,
    containerDetailsQueries,
    inventoryPage,
    isFetchingInventory,
    isInventoryError,
    refetchInventory,
    inventoryRows,
    inventoryTotal,
    inventoryTotalPages,
    filtersReady,
    inventoryComplete,
    filterLoadError,
    loadingFullInventory,
    loadAllInventory,
    loadingStockItems,
    isLoading,
    isLoadingOtw,
    loadedOtwCount,
    calculateCombinedData,
  } = combinedInventoryData;

  const combinedData = useMemo(() => calculateCombinedData(inventoryRows), [calculateCombinedData, inventoryRows]);

  const filteredAll = useMemo(() => {
    if (!search.trim()) return combinedData;
    return combinedData.filter((r) => searchAny(search, r.stockItemName, r.stockItemCode));
  }, [combinedData, search]);

  const stockGroups = useMemo((): StockGroupSummary[] => {
    const groupMap = new Map<string, StockGroupSummary>();
    const key = (id: number | null) => (id === null ? "__null__" : String(id));

    filteredAll.forEach((row) => {
      const k = key(row.stockGroupId);
      const existing = groupMap.get(k);
      if (existing) {
        existing.itemCount += 1;
        existing.otwQty += row.otwQty;
        existing.inHandQty += row.inHandQty;
        existing.totalQty += row.totalQty;
        existing.inHandValue += row.inHandValue;
        existing.combinedValue += row.combinedValue;
      } else {
        groupMap.set(k, {
          stockGroupId: row.stockGroupId,
          stockGroupName: row.stockGroupName || "Uncategorized",
          itemCount: 1,
          otwQty: row.otwQty,
          inHandQty: row.inHandQty,
          totalQty: row.totalQty,
          inHandValue: row.inHandValue,
          combinedValue: row.combinedValue,
        });
      }
    });

    return Array.from(groupMap.values()).sort((a, b) => a.stockGroupName.localeCompare(b.stockGroupName));
  }, [filteredAll]);

  const groupItems = useMemo(() => {
    if (selectedGroupId === undefined) return [];
    return filteredAll.filter((r) => r.stockGroupId === selectedGroupId);
  }, [filteredAll, selectedGroupId]);

  const totals = useMemo(
    () => ({
      items: filteredAll.length,
      otwQty: filteredAll.reduce((s, r) => s + r.otwQty, 0),
      inHandQty: filteredAll.reduce((s, r) => s + r.inHandQty, 0),
      totalQty: filteredAll.reduce((s, r) => s + r.totalQty, 0),
      combinedValue: filteredAll.reduce((s, r) => s + r.combinedValue, 0),
    }),
    [filteredAll]
  );

  const drillGroup = selectedGroupId !== undefined ? stockGroups.find((g) => g.stockGroupId === selectedGroupId) : null;

  const isDrillMode = viewMode === "groups" && selectedGroupId !== undefined;

  const handleExport = async () => {
    try {
      if (!selectedCompany?.id) throw new Error("Choose a company before exporting");
      if (containerDetailsQueries.some((query) => query.isLoading || query.isError || !query.data)) {
        throw new Error("OTW container details are not fully loaded; refresh before exporting");
      }
      if (includeZero && loadingStockItems) {
        throw new Error("Stock items are still loading; retry after loading completes");
      }

      // The page deliberately previews 100 inventory rows. Export must fetch
      // ALL pages, not the preview, and reject a truncated or moving dataset.
      const pageSize = 100;
      const inventoryForExport: InventoryRow[] = [];
      let expectedTotal: number | null = null;
      let totalPages = 1;
      for (let page = 1; page <= totalPages; page += 1) {
        const response = await fetch("/api/inventory?page=" + page + "&pageSize=" + pageSize, {
          credentials: "include",
        });
        if (!response.ok) throw new Error("Inventory export page " + page + " failed");
        const payload = (await response.json()) as {
          data?: InventoryRow[];
          total?: number;
          totalPages?: number;
          page?: number;
        };
        if (
          !Array.isArray(payload.data) ||
          typeof payload.total !== "number" ||
          !Number.isSafeInteger(payload.total) ||
          payload.total < 0 ||
          typeof payload.totalPages !== "number" ||
          !Number.isSafeInteger(payload.totalPages) ||
          (payload.totalPages < 1 && !(payload.totalPages === 0 && payload.total === 0)) ||
          (payload.totalPages ?? 0) > 10_000 ||
          (payload.page != null && payload.page !== page)
        ) {
          throw new Error("Inventory export returned invalid pagination metadata");
        }
        if (expectedTotal === null) {
          expectedTotal = payload.total!;
          totalPages = Math.max(1, payload.totalPages!);
        } else if (payload.total !== expectedTotal || Math.max(1, payload.totalPages!) !== totalPages) {
          throw new Error("Inventory changed while exporting; please retry");
        }
        inventoryForExport.push(...payload.data);
      }
      if (inventoryForExport.length !== expectedTotal) {
        throw new Error("Inventory export is incomplete; please retry");
      }

      const completeCombined = calculateCombinedData(inventoryForExport);
      const searched = search.trim()
        ? completeCombined.filter((row) => searchAny(search, row.stockItemName, row.stockItemCode))
        : completeCombined;
      const exportRows = isDrillMode ? searched.filter((row) => row.stockGroupId === selectedGroupId) : searched;
      const data = exportRows.map((row) => ({
        "Item Name": row.stockItemName,
        "Stock Group": row.stockGroupName || "Uncategorized",
        "OTW Qty": row.otwQty,
        "In-Hand Qty": row.inHandQty,
        "Total Qty": row.totalQty,
        "Avg Rate": Number(row.avgRate.toFixed(2)),
        "Total Value": Number(row.combinedValue.toFixed(2)),
      }));
      const fileName = isDrillMode
        ? "combined_inventory_" + (drillGroup?.stockGroupName || "group").replace(/\s+/g, "_") + ".xlsx"
        : "combined_inventory.xlsx";
      const { columnsFromOperationalRows, exportOperationalWorkbook } = await import("@/lib/operationalExcelExport");
      await exportOperationalWorkbook({
        title: "Combined Inventory",
        fileName,
        companyName: selectedCompany.name,
        currencyCode: "USD",
        filters: [
          { label: "Search", value: search || "All" },
          { label: "Stock Group", value: isDrillMode ? drillGroup?.stockGroupName || "Uncategorized" : "All" },
        ],
        sheets: [
          {
            name: "Combined Inventory",
            rows: data,
            columns: columnsFromOperationalRows(data, {
              orderedHeaders: [
                "Item Name",
                "Stock Group",
                "OTW Qty",
                "In-Hand Qty",
                "Total Qty",
                "Avg Rate",
                "Total Value",
              ],
              types: {
                "OTW Qty": "decimal",
                "In-Hand Qty": "decimal",
                "Total Qty": "decimal",
                "Avg Rate": "money",
                "Total Value": "money",
              },
            }),
          },
        ],
      });
    } catch (error) {
      // Prefer a useful error to a silently partial workbook.
      toast({
        title: "Inventory export failed",
        description: error instanceof Error ? error.message : "Could not export inventory",
        variant: "destructive",
      });
    }
  };
  return {
    inventoryPage,
    isInventoryError,
    drillGroup,
    filteredAll,
    formatAmount,
    groupItems,
    handleExport,
    headerActions,
    includeZero,
    inventoryRows,
    inventoryTotal,
    inventoryTotalPages,
    filtersReady,
    inventoryComplete,
    filterLoadError,
    loadingFullInventory,
    loadAllInventory,
    filterScope: JSON.stringify([selectedCompany?.id, selectedGroupId, includeZero, viewMode]),
    isDrillMode,
    isFetchingInventory,
    isLoading,
    isLoadingOtw,
    loadedOtwCount,
    otwContainers,
    refetchInventory,
    search,
    setIncludeZero,
    setSearch,
    setSelectedGroupId,
    setViewMode,
    stockGroups,
    totals,
    viewMode,
  };
}
