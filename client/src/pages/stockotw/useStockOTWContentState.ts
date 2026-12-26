import { hasStockOtwFilters, sourceFailed } from "./stockOtwDisplayState";
import { useOtwItems } from "./useOtwItems";
import { useOtwContainers } from "./useOtwContainers";
import { scopedHistoryViewState } from "@/hooks/use-history-view-state";
// Extracted from ./StockOTW.tsx to keep that module under the source-size cap.
import { searchAny } from "@shared/searchNormalization";
import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useCurrencyContext } from "@/contexts/CurrencyContext";
import { useUsdReportProjection } from "@/hooks/use-usd-report-projection";
import type { Container } from "@shared/schema";
import { useCompany } from "@/contexts/CompanyContext";
import { useErpCostFields } from "@/hooks/useErpCostFields";
import { useToolbarColumnRules } from "@/pages/stock-ledger/useToolbarColumnRules";
import { stockOtwColumns } from "./stockOtwColumnHeaders";
import { companyQueryKey } from "@/lib/companyQueryScope";
import { areErpExportCostsHidden } from "@shared/erpPageGrantInput";
import { useToast } from "@/hooks/use-toast";
import type { SpContainerWithLines } from "../containers/types";
import { exportStockOtwExcel } from "./exportStockOtwExcel";
import { type GroupedStockItem, type StockItem } from "@/lib/stockOtwWirePayload";
import { buildColumnFiltersReady, combineStockOtwLines, groupStockOtwItems } from "./groupStockOtwItems";
import { stockotwText, stockotwCatalog } from "@/i18n/catalog/stockotw";
import { useModuleTranslation } from "@/i18n/moduleCatalog";

const useView = scopedHistoryViewState("stock-otw");
const emptyContainers: Container[] = [];
const emptyStockItems: StockItem[] = [];
const emptySpContainers: SpContainerWithLines[] = [];

export function useStockOTWContentState({
  showCombined,
  onToggleCombined,
}: {
  showCombined: boolean;
  onToggleCombined: () => void;
}) {
  const { t } = useModuleTranslation(stockotwCatalog);
  const { formatAmount } = useCurrencyContext();
  const projection = useUsdReportProjection();
  const { selectedCompany } = useCompany();
  const costFields = useErpCostFields();
  const canExportCosts = !!costFields && !areErpExportCostsHidden(costFields, "stock_rates", "container_costs");
  const { toast } = useToast();
  const isSupplierPartner = selectedCompany?.companyType === "supplier_partner";
  const [searchTerm, setSearchTerm] = useView("searchTerm", "");
  const [selectedGrade, setSelectedGrade] = useView<string>("selectedGrade", "all");
  const [selectedCategory, setSelectedCategory] = useView<string[]>("selectedCategory", []);
  const [selectedSupplier, setSelectedSupplier] = useView<string[]>("selectedSupplier", []);
  const [expandedItems, setExpandedItems] = useView("expandedItems", new Set<string>());
  const [isExporting, setIsExporting] = useState(false);

  const {
    data: loadedContainers,
    isLoading: loadingContainers,
    isFetching: fetchingContainers,
    error: containersError,
    refetch: refetchContainers,
  } = useOtwContainers(selectedCompany);
  const {
    data: loadedOtwItems,
    isLoading: loadingOtwItems,
    isFetching: fetchingOtwItems,
    error: otwItemsError,
    refetch: refetchOtwItems,
  } = useOtwItems(selectedCompany);
  // Native SP containers live outside regular ERP container/PO tables.
  const {
    data: loadedSpContainers,
    isLoading: loadingSpContainers,
    isFetching: fetchingSpContainers,
    error: spContainersError,
    refetch: refetchSpContainers,
  } = useQuery<SpContainerWithLines[]>({
    queryKey: companyQueryKey("/api/sp/containers", selectedCompany?.id),
    queryFn: async () => {
      const response = await fetch("/api/sp/containers", { credentials: "include" });
      if (!response.ok) throw new Error(stockotwText("stockotw.failedToLoadSupplier"));
      return response.json();
    },
    enabled: !!selectedCompany?.id && isSupplierPartner,
  });
  const containers = loadedContainers ?? emptyContainers;
  const otwItemsRaw = loadedOtwItems ?? emptyStockItems;
  const spContainers = loadedSpContainers ?? emptySpContainers;
  const otwContainers = useMemo(() => containers.filter((c) => c.status === "OTW"), [containers]);
  const spOtwContainers = useMemo(() => {
    const erpNumbers = new Set(otwContainers.map((c) => c.containerNumber?.trim().toUpperCase()).filter(Boolean));
    // An imported PO may have both a native SP and an ERP representation.
    return spContainers.filter(
      (c) => c.status === "open" && (!c.containerNumber || !erpNumbers.has(c.containerNumber.trim().toUpperCase()))
    );
  }, [otwContainers, spContainers]);
  const otwContainerCount = otwContainers.length + spOtwContainers.length;
  const isLoading = loadingContainers || loadingOtwItems || (isSupplierPartner && loadingSpContainers);
  const containersFailed = sourceFailed(containersError);
  const otwItemsFailed = sourceFailed(otwItemsError);
  const spContainersFailed = sourceFailed(spContainersError, isSupplierPartner);
  const hasErrors = [containersFailed, otwItemsFailed, spContainersFailed].some(Boolean);
  const hasLoadedSources =
    loadedContainers !== undefined &&
    loadedOtwItems !== undefined &&
    (!isSupplierPartner || loadedSpContainers !== undefined);
  const isRetryingSources = () =>
    (containersFailed && fetchingContainers) ||
    (otwItemsFailed && fetchingOtwItems) ||
    (spContainersFailed && fetchingSpContainers);
  const isRetrying = isRetryingSources();

  const retryFailedQueries = () => {
    if (containersFailed) void refetchContainers();
    if (otwItemsFailed) void refetchOtwItems();
    if (spContainersFailed) void refetchSpContainers();
  };

  const stockItems: StockItem[] = useMemo(
    () => combineStockOtwLines(otwItemsRaw, spOtwContainers),
    [otwItemsRaw, spOtwContainers]
  );

  const groupedItems: GroupedStockItem[] = useMemo(() => groupStockOtwItems(stockItems), [stockItems]);

  const gradeOptions = useMemo(() => {
    const seen = new Map<string, string>();
    groupedItems.forEach((item) => {
      if (item.gradeName) seen.set(item.gradeName, item.gradeName);
    });
    return Array.from(seen.values()).sort();
  }, [groupedItems]);

  const categoryOptions = useMemo(() => {
    const seen = new Map<string, string>();
    groupedItems.forEach((item) => {
      if (item.categoryName) seen.set(item.categoryName, item.categoryName);
    });
    return Array.from(seen.values()).sort();
  }, [groupedItems]);

  const supplierOptions = useMemo(() => buildSupplierOptions(groupedItems), [groupedItems]);

  const toolbarItems = groupedItems.filter((item) => {
    if (selectedGrade !== "all" && item.gradeName !== selectedGrade) return false;
    if (selectedCategory.length > 0 && !selectedCategory.includes(item.categoryName ?? "")) return false;
    if (selectedSupplier.length > 0 && !item.containers.some((c) => selectedSupplier.includes(c.supplierName)))
      return false;
    if (searchTerm === "") return true;
    return (
      searchAny(searchTerm, item.stockItemName, item.gradeName, item.categoryName) ||
      item.containers.some((c) => searchAny(searchTerm, c.containerNumber, c.supplierName))
    );
  });

  const columnFiltersReady = buildColumnFiltersReady({
    hasLoadedSources,
    hasErrors,
    isLoading,
    fetchingContainers,
    fetchingOtwItems,
    isSupplierPartner,
    fetchingSpContainers,
  });
  const columnFilterScope = JSON.stringify([
    selectedCompany?.id,
    selectedCompany?.role,
    selectedGrade,
    selectedCategory,
    selectedSupplier,
    searchTerm,
    columnFiltersReady,
    canExportCosts,
  ]);
  const columnRules = useToolbarColumnRules(
    columnFiltersReady ? toolbarItems : [],
    stockOtwColumns(canExportCosts),
    columnFilterScope,
    "stock-otw",
    t("stockotw.stockOnTheWay2")
  );
  // Footer and export follow the visible items, as they followed the toolbar before.
  const filteredItems = columnFiltersReady ? columnRules.filteredRows : toolbarItems;

  const toggleItemExpanded = (itemName: string) => {
    setExpandedItems((prev) => {
      const newSet = new Set(prev);
      if (newSet.has(itemName)) {
        newSet.delete(itemName);
      } else {
        newSet.add(itemName);
      }
      return newSet;
    });
  };

  const totalQuantity = filteredItems.reduce((sum, item) => sum + item.totalQuantity, 0);
  const totalValue = filteredItems.reduce((sum, item) => sum + item.totalCost, 0);
  const uniqueItemCount = filteredItems.length;
  const containerGrandTotal =
    otwContainers.reduce((sum, c) => sum + parseFloat(c.grandTotal || "0"), 0) +
    spOtwContainers.reduce((sum, c) => sum + parseFloat(c.invoiceTotalUsd || "0"), 0);
  const resolveIsFiltered = () =>
    columnRules.active ||
    searchTerm.trim() !== "" ||
    selectedGrade !== "all" ||
    selectedCategory.length > 0 ||
    selectedSupplier.length > 0;
  const isFiltered = resolveIsFiltered();
  const displayTotal = isFiltered ? totalValue : containerGrandTotal;

  const hasActiveFilters = hasStockOtwFilters(searchTerm, selectedGrade, selectedCategory, selectedSupplier);

  const clearFilters = () => {
    setSearchTerm("");
    setSelectedGrade("all");
    setSelectedCategory([]);
    setSelectedSupplier([]);
  };

  const exportToExcel = async () => {
    if (isExporting || !columnFiltersReady || filteredItems.length === 0) return;
    setIsExporting(true);
    try {
      await exportStockOtwExcel({
        filteredItems,
        otwContainerCount,
        totalQuantity,
        displayTotal,
        canExportCosts,
        projection,
        formatAmount,
        searchTerm,
        selectedGrade,
        selectedCategory,
        selectedSupplier,
      });
    } catch (error) {
      toast({
        title: stockotwText("stockotw.exportFailed"),
        description: error instanceof Error ? error.message : stockotwText("stockotw.pleaseTryAgain"),
        variant: "destructive",
      });
    } finally {
      setIsExporting(false);
    }
  };
  const inventoryFilters = {
    categoryOptions,
    clearFilters,
    gradeOptions,
    hasActiveFilters,
    searchTerm,
    selectedCategory,
    selectedGrade,
    setSearchTerm,
    setSelectedCategory,
    setSelectedGrade,
  };
  return {
    ...inventoryFilters,
    columnFiltersReady,
    columnCostFieldsAllowed: canExportCosts,
    columnFilterScope,
    columnRules,
    containerGrandTotal,
    containersFailed,
    displayTotal,
    expandedItems,
    exportToExcel,
    filteredItems,
    formatAmount,
    groupedItems,
    hasErrors,
    hasLoadedSources,
    isRetrying,
    isExporting,
    isLoading,
    onToggleCombined,
    otwContainerCount,
    otwItemsFailed,
    retryFailedQueries,
    selectedSupplier,
    setSelectedSupplier,
    showCombined,
    spContainersFailed,
    stockItems,
    supplierOptions,
    toggleItemExpanded,
    totalQuantity,
    uniqueItemCount,
  };
}

function buildSupplierOptions(groupedItems: GroupedStockItem[]) {
  const seen = new Set<string>();
  groupedItems.forEach((item) => {
    item.containers.forEach((c) => {
      if (c.supplierName) seen.add(c.supplierName);
    });
  });
  return Array.from(seen).sort();
}
