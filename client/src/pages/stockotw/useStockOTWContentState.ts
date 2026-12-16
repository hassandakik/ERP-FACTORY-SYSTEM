import { scopedHistoryViewState } from "@/hooks/use-history-view-state";
// Extracted from ./StockOTW.tsx to keep that module under the source-size cap.
import { searchAny } from "@shared/searchNormalization";
import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { isAbortError } from "@/lib/abortError";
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
import {
  expandStockOtwWirePayload,
  type GroupedStockItem,
  type StockItem,
  type StockOtwWirePayload,
} from "@/lib/stockOtwWirePayload";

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
  } = useQuery<Container[]>({
    // This page only needs OTW id/status/grandTotal. Keep the compact profile
    // in queryKey[0] because the shared React Query fetcher uses that element
    // as the literal request URL.
    queryKey: companyQueryKey("/api/containers?profile=otw-summary", selectedCompany?.id),
    enabled: !!selectedCompany?.id,
  });

  // Single bulk query replaces the N-per-container useQueries fan-out
  const {
    data: loadedOtwItems,
    isLoading: loadingOtwItems,
    isFetching: fetchingOtwItems,
    error: otwItemsError,
    refetch: refetchOtwItems,
  } = useQuery<StockOtwWirePayload, Error, StockItem[]>({
    // Request the dictionary-compressed contract explicitly. Production data
    // has thousands of item/container pairs, so even the older flat compact
    // profile can exceed the operational response budget.
    queryKey: companyQueryKey("/api/containers/otw-items?profile=stock-otw-v2", selectedCompany?.id),
    select: expandStockOtwWirePayload,
    enabled: !!selectedCompany?.id,
  });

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
      if (!response.ok) throw new Error("Failed to load Supplier Partner containers");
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
  const containersFailed = Boolean(containersError && !isAbortError(containersError));
  const otwItemsFailed = Boolean(otwItemsError && !isAbortError(otwItemsError));
  const spContainersFailed = Boolean(isSupplierPartner && spContainersError && !isAbortError(spContainersError));
  const hasErrors = containersFailed || otwItemsFailed || spContainersFailed;
  const hasLoadedSources =
    loadedContainers !== undefined &&
    loadedOtwItems !== undefined &&
    (!isSupplierPartner || loadedSpContainers !== undefined);
  const isRetryingSources = () => ((containersFailed && fetchingContainers) ||
    (otwItemsFailed && fetchingOtwItems) ||
    (spContainersFailed && fetchingSpContainers));
  const isRetrying =
    isRetryingSources();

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

  const supplierOptions = useMemo(() => {
    const seen = new Set<string>();
    groupedItems.forEach((item) => {
      item.containers.forEach((c) => {
        if (c.supplierName) seen.add(c.supplierName);
      });
    });
    return Array.from(seen).sort();
  }, [groupedItems]);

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

  const columnFiltersReady =
    buildColumnFiltersReady(hasLoadedSources, hasErrors, isLoading, fetchingContainers, fetchingOtwItems, isSupplierPartner, fetchingSpContainers);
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
    "Stock on the way column filters"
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
  const isFiltered =
    columnRules.active ||
    searchTerm.trim() !== "" ||
    selectedGrade !== "all" ||
    selectedCategory.length > 0 ||
    selectedSupplier.length > 0;
  const displayTotal = isFiltered ? totalValue : containerGrandTotal;

  const hasActiveFilters =
    searchTerm !== "" || selectedGrade !== "all" || selectedCategory.length > 0 || selectedSupplier.length > 0;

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
        title: "Export failed",
        description: error instanceof Error ? error.message : "Please try again.",
        variant: "destructive",
      });
    } finally {
      setIsExporting(false);
    }
  };
  const inventoryFilters = { categoryOptions, clearFilters, gradeOptions, hasActiveFilters, searchTerm, selectedCategory, selectedGrade, setSearchTerm, setSelectedCategory, setSelectedGrade };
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

function buildColumnFiltersReady(
  hasLoadedSources: boolean,
  hasErrors: boolean,
  isLoading: boolean,
  fetchingContainers: boolean,
  fetchingOtwItems: boolean,
  isSupplierPartner: boolean,
  fetchingSpContainers: boolean
) {
  return (
    hasLoadedSources &&
    !hasErrors &&
    !isLoading &&
    !fetchingContainers &&
    !fetchingOtwItems &&
    !(isSupplierPartner && fetchingSpContainers)
  );
}

function combineStockOtwLines(otwItemsRaw: StockItem[], spOtwContainers: SpContainerWithLines[]): StockItem[] {
  const nativeLines: StockItem[] = [];
  for (const container of spOtwContainers) {
    const factor = 1 - Number(container.discountPct || 0) / 100;
    for (const line of container.lines ?? []) {
      const qty = Number(line.qty || 0);
      const rate = Number(line.unitRateUsd || 0) * factor;
      nativeLines.push({
        stockItemCode: line.articleCode || "",
        stockItemName: line.description || line.articleCode || "Unnamed item",
        quantity: String(qty),
        totalCost: String(qty * rate),
        rate: String(rate),
        containerNumber: container.containerNumber || container.invoiceNumber || "SP #" + container.id,
        supplierName: container.supplierName || "",
        importDate: container.invoiceDate || "",
        gradeId: null,
        gradeName: null,
        categoryId: null,
        categoryName: null,
      });
    }
  }
  return [...otwItemsRaw, ...nativeLines];
}

function groupStockOtwItems(stockItems: StockItem[]): GroupedStockItem[] {
  const grouped = new Map<string, GroupedStockItem>();
  stockItems.forEach((item) => {
    const name = item.stockItemName;
    const qty = parseFloat(item.quantity || "0");
    const cost = parseFloat(item.totalCost || "0");
    let group = grouped.get(name);
    if (!group) {
      group = {
        stockItemName: name,
        totalQuantity: 0,
        totalCost: 0,
        containerCount: 0,
        gradeName: item.gradeName ?? null,
        categoryName: item.categoryName ?? null,
        containers: [],
      };
      grouped.set(name, group);
    }
    if (!group.gradeName && item.gradeName) group.gradeName = item.gradeName;
    if (!group.categoryName && item.categoryName) group.categoryName = item.categoryName;
    group.totalQuantity += isNaN(qty) ? 0 : qty;
    group.totalCost += isNaN(cost) ? 0 : cost;
    const existingContainer = group.containers.find((c) => c.containerNumber === item.containerNumber);
    const itemRate = parseFloat(item.rate || "0");
    if (existingContainer) {
      existingContainer.quantity += isNaN(qty) ? 0 : qty;
      existingContainer.cost += isNaN(cost) ? 0 : cost;
    } else {
      group.containers.push({
        containerNumber: item.containerNumber,
        quantity: isNaN(qty) ? 0 : qty,
        cost: isNaN(cost) ? 0 : cost,
        rate: isNaN(itemRate) ? 0 : itemRate,
        supplierName: item.supplierName,
      });
    }
  });
  grouped.forEach((group) => {
    group.containerCount = group.containers.length;
  });
  return Array.from(grouped.values()).sort((a, b) => a.stockItemName.localeCompare(b.stockItemName));
}
