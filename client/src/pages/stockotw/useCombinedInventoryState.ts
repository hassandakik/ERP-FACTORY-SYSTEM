// Extracted from ./CombinedInventory.tsx to keep that module under the source-size cap.
import { searchAny } from "@shared/searchNormalization";
import { useEffect, useMemo, useRef } from "react";
import { useErpCostFields } from "@/hooks/useErpCostFields";
import { areErpExportCostsHidden } from "@shared/erpPageGrantInput";
import { assertCompanyReadSnapshot, captureCompanyReadSnapshot } from "@/lib/companyCacheScope";
import type { CombinedInventoryProps, CombinedRow, StockGroupSummary } from "./CombinedInventoryTypes";
import { loadCompleteCombinedInventory } from "./loadCompleteCombinedInventory";
import { useCombinedInventoryData } from "./useCombinedInventoryData";
import { stockotwText } from "@/i18n/catalog/stockotw";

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
    inventoryPage,
    isFetchingInventory,
    isInventoryError,
    refetchInventory,
    inventoryRows,
    inventoryTotal,
    inventoryTotalPages,
    filtersReady,
    exportSourcesReady,
    inventoryComplete,
    filterLoadError,
    loadingFullInventory,
    loadAllInventory,
    isLoading,
    isLoadingOtw,
    loadedOtwCount,
    calculateCombinedData,
  } = combinedInventoryData;

  const costFields = useErpCostFields();
  // Both inventory and container costs contribute to every derived monetary
  // column. Until both permissions are resolved, expose quantities only.
  const costFieldsAllowed =
    costFields !== undefined && !areErpExportCostsHidden(costFields, "stock_rates", "container_costs");
  const costAllowedRef = useRef(costFieldsAllowed);
  costAllowedRef.current = costFieldsAllowed;
  const exportRequest = useRef<AbortController | null>(null);
  useEffect(
    () => () => exportRequest.current?.abort(),
    [selectedCompany?.id, selectedCompany?.role, costFieldsAllowed]
  );

  const combinedData = useMemo(() => calculateCombinedData(inventoryRows), [calculateCombinedData, inventoryRows]);

  const filteredAll = useMemo(() => {
    if (!search.trim()) return combinedData;
    return combinedData.filter((r) => searchAny(search, r.stockItemName, r.stockItemCode));
  }, [combinedData, search]);

  const stockGroups = useStockGroups(filteredAll);
  const groupItems = useMemo(() => {
    if (selectedGroupId === undefined) return [];
    return filteredAll.filter((r) => r.stockGroupId === selectedGroupId);
  }, [filteredAll, selectedGroupId]);

  const totals = useMemo(() => buildTotals(filteredAll), [filteredAll]);

  const drillGroup = selectedGroupId !== undefined ? stockGroups.find((g) => g.stockGroupId === selectedGroupId) : null;

  const isDrillMode = viewMode === "groups" && selectedGroupId !== undefined;

  const handleExport = async () => {
    exportRequest.current?.abort();
    const controller = new AbortController();
    exportRequest.current = controller;
    const companySnapshot = captureCompanyReadSnapshot();
    const includeCosts = costFieldsAllowed;
    const assertExportScope = () => {
      controller.signal.throwIfAborted();
      assertCompanyReadSnapshot(companySnapshot);
      if (includeCosts && !costAllowedRef.current) throw new Error(stockotwText("stockotw.inventoryCostAccessChanged"));
    };
    try {
      assertExportScope();
      if (!selectedCompany?.id) throw new Error(stockotwText("stockotw.chooseACompanyBefore"));
      if (!exportSourcesReady) {
        throw new Error(stockotwText("stockotw.inventorySourceDataIs"));
      }

      // Reuse the same validated full-inventory reader used by column filtering.
      // Preserve the existing whole-report/search/group export scope.
      const { data: inventoryForExport } = await loadCompleteCombinedInventory(controller.signal);
      assertExportScope();
      const completeCombined = calculateCombinedData(inventoryForExport);
      const searched = search.trim()
        ? completeCombined.filter((row) => searchAny(search, row.stockItemName, row.stockItemCode))
        : completeCombined;
      const exportRows = isDrillMode ? searched.filter((row) => row.stockGroupId === selectedGroupId) : searched;
      const data = exportRows.map((row) => ({
        "Item Name": row.stockItemName,
        "Stock Group": row.stockGroupName || stockotwText("stockotw.uncategorized"),
        "OTW Qty": row.otwQty,
        "In-Hand Qty": row.inHandQty,
        "Total Qty": row.totalQty,
        ...(includeCosts
          ? {
              "Avg Rate": Number(row.avgRate.toFixed(2)),
              "Total Value": Number(row.combinedValue.toFixed(2)),
            }
          : {}),
      }));
      const fileName = isDrillMode
        ? "combined_inventory_" + (drillGroup?.stockGroupName || "group").replace(/\s+/g, "_") + ".xlsx"
        : "combined_inventory.xlsx";
      const { columnsFromOperationalRows, exportOperationalWorkbook } = await import("@/lib/operationalExcelExport");
      assertExportScope();
      const buildExportOperationalWorkbookInput = () => ({
        assertBeforeDownload: assertExportScope,
        title: stockotwText("stockotw.combinedInventory"),
        fileName,
        companyName: selectedCompany.name,
        currencyCode: "USD",
        filters: [
          { label: stockotwText("stockotw.search"), value: search || stockotwText("stockotw.all") },
          {
            label: stockotwText("stockotw.stockGroup"),
            value: isDrillMode
              ? drillGroup?.stockGroupName || stockotwText("stockotw.uncategorized")
              : stockotwText("stockotw.all"),
          },
        ],
        sheets: [
          {
            name: stockotwText("stockotw.combinedInventory"),
            rows: data,
            columns: columnsFromOperationalRows(data, {
              orderedHeaders: [
                "Item Name",
                "Stock Group",
                "OTW Qty",
                "In-Hand Qty",
                "Total Qty",
                ...(includeCosts ? ["Avg Rate", "Total Value"] : []),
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
      await exportOperationalWorkbook(buildExportOperationalWorkbookInput());
    } catch (error) {
      if (controller.signal.aborted) return;
      // Prefer a useful error to a silently partial workbook.
      toast({
        title: stockotwText("stockotw.inventoryExportFailed"),
        description: error instanceof Error ? error.message : stockotwText("stockotw.couldNotExportInventory"),
        variant: "destructive",
      });
    } finally {
      if (exportRequest.current === controller) exportRequest.current = null;
    }
  };
  const inventoryStatus = {
    inventoryPage,
    isInventoryError,
    inventoryRows,
    inventoryTotal,
    inventoryTotalPages,
    inventoryComplete,
    loadingFullInventory,
    loadAllInventory,
    isFetchingInventory,
    refetchInventory,
  };
  return {
    ...inventoryStatus,
    drillGroup,
    filteredAll,
    formatAmount,
    groupItems,
    handleExport,
    headerActions,
    includeZero,
    filtersReady,
    filterLoadError,
    costFieldsAllowed,
    filterScope: JSON.stringify([
      selectedCompany?.id,
      selectedCompany?.role,
      selectedGroupId,
      includeZero,
      viewMode,
      search,
      costFieldsAllowed,
    ]),
    isDrillMode,
    isLoading,
    isLoadingOtw,
    loadedOtwCount,
    otwContainers,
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
function buildTotals(filteredAll: CombinedRow[]): {
  items: number;
  otwQty: number;
  inHandQty: number;
  totalQty: number;
  combinedValue: number;
} {
  return {
    items: filteredAll.length,
    otwQty: filteredAll.reduce((s, r) => s + r.otwQty, 0),
    inHandQty: filteredAll.reduce((s, r) => s + r.inHandQty, 0),
    totalQty: filteredAll.reduce((s, r) => s + r.totalQty, 0),
    combinedValue: filteredAll.reduce((s, r) => s + r.combinedValue, 0),
  };
}

function useStockGroups(filteredAll: ReturnType<ReturnType<typeof useCombinedInventoryData>["calculateCombinedData"]>) {
  return useMemo((): StockGroupSummary[] => {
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
          stockGroupName: row.stockGroupName || stockotwText("stockotw.uncategorized"),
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
}
