import { useMemo } from "react";
import { useUsdReportProjection } from "@/hooks/use-usd-report-projection";
import { getTopProfitCompanyByItem, groupMarketRows } from "./itemMarketAnalysisGrouping";
import { fetchSalePriceExportRows } from "./itemMarketAnalysisSalePrices";
import { type MarketRow, normalizeItemCode } from "./itemMarketAnalysisParts";
import { useItemMarketAnalysisData } from "./useItemMarketAnalysisData";
import { itemMarketAnalysisText } from "@/i18n/catalog/item-market-analysis";

export function useItemMarketAnalysisModel() {
  const viewingProjection = useUsdReportProjection();
  const itemMarketAnalysisData = useItemMarketAnalysisData();
  const {
    selectedCompany,
    formatAmount,
    toast,
    isExporting,
    setIsExporting,
    period,
    setPeriod,
    search,
    setSearch,
    debouncedSearch,
    selectedStockGroupNames,
    setSelectedStockGroupNames,
    stockGroupPopoverOpen,
    setStockGroupPopoverOpen,
    profitDirection,
    setProfitDirection,
    selectedCompanyIds,
    companyPopoverOpen,
    setCompanyPopoverOpen,
    expandedItemCode,
    setExpandedItemCode,
    expandedSalePriceKey,
    setExpandedSalePriceKey,
    visibleRowCount,
    setVisibleRowCount,
    includeOffloadingCost,
    setIncludeOffloadingCost,
    erpCompanies,
    multiCompany,
    toggleCompany,
    toggleStockGroup,
    data,
    isLoading,
    isFetching,
    isError,
    error,
    refetch,
    comparableToSalesReport,
    salesReportReconciliation,
    stockGroups,
    rows,
    columnRules,
  } = itemMarketAnalysisData;

  const { summary, selectedCompanyNames, companySummaries, topProfitCompanyByItem, groupedRows } = useMarketSummaries({
    rows,
    erpCompanies,
    selectedCompanyIds,
  });

  const handleExportExcel = async () => {
    if (!data || isFetching || isExporting || search.trim() !== debouncedSearch) return;
    setIsExporting(true);
    try {
      const salePriceRows = await fetchSalePriceExportRows(rows, {
        startDate: period.fromDate,
        endDate: period.toDate,
      });

      const { exportItemMarketAnalysisExcel } = await import("./itemMarketAnalysisExport");
      await exportItemMarketAnalysisExcel({
        groups: groupedRows,
        viewingProjection,
        rows,
        companySummaries,
        summary,
        salePriceRows,
        startDate: period.fromDate,
        endDate: period.toDate,
        search: debouncedSearch,
        stockGroups: selectedStockGroupNames,
        companyNames: selectedCompanyNames.map((company) => company.name),
        profitDirection,
        includeOffloadingCost,
        generatedAt: data.generatedAt,
      });
      toast(exportedMessage(groupedRows, rows));
    } catch (error) {
      toast({
        title: itemMarketAnalysisText("item-market-analysis.excelExportFailed"),
        description:
          error instanceof Error ? error.message : itemMarketAnalysisText("item-market-analysis.couldNotGenerateThe"),
        variant: "destructive",
      });
    } finally {
      setIsExporting(false);
    }
  };

  const visibleRows = rows.slice(0, visibleRowCount);
  const visibleGroupedRows = groupedRows.slice(0, visibleRowCount);
  const totalVisibleSourceRows = multiCompany ? groupedRows.length : rows.length;

  const reportFilters = { period, setPeriod, search, setSearch, debouncedSearch };
  return {
    columnRules,
    selectedCompany,
    formatAmount,
    isExporting,
    ...reportFilters,
    selectedStockGroupNames,
    setSelectedStockGroupNames,
    stockGroupPopoverOpen,
    setStockGroupPopoverOpen,
    profitDirection,
    setProfitDirection,
    selectedCompanyIds,
    companyPopoverOpen,
    setCompanyPopoverOpen,
    expandedItemCode,
    setExpandedItemCode,
    expandedSalePriceKey,
    setExpandedSalePriceKey,
    visibleRowCount,
    setVisibleRowCount,
    includeOffloadingCost,
    setIncludeOffloadingCost,
    erpCompanies,
    multiCompany,
    toggleCompany,
    toggleStockGroup,
    data,
    isLoading,
    isFetching,
    isError,
    error,
    refetch,
    comparableToSalesReport,
    salesReportReconciliation,
    stockGroups,
    rows,
    summary,
    selectedCompanyNames,
    companySummaries,
    topProfitCompanyByItem,
    groupedRows,
    handleExportExcel,
    visibleRows,
    visibleGroupedRows,
    totalVisibleSourceRows,
  };
}

export type ItemMarketAnalysisModel = ReturnType<typeof useItemMarketAnalysisModel>;

function exportedMessage(
  groupedRows: {
    itemKey: string;
    code: string;
    name: string;
    stockGroupName: string | null;
    companyRows: MarketRow[];
    importCount: number;
    importedQty: number;
    purchaseValue: number | null;
    weightedPurchaseCost: number | null;
    purchaseValueWithOffloading: number | null;
    weightedPurchaseCostWithOffloading: number | null;
    purchaseCurrencies: string[];
    soldQty: number;
    revenue: number;
    historicalCost: number;
    profit: number;
    avgSellingPrice: number;
    profitPerUnit: number;
    marginPct: number;
    marketStatus: "losing" | "strong" | "watch" | "no_sales";
  }[],
  rows: MarketRow[]
) {
  return {
    title: itemMarketAnalysisText("item-market-analysis.excelExported"),
    description: itemMarketAnalysisText("item-market-analysis.exportedItemsAndCompany", {
      count: String(groupedRows.length),
      count2: rows.length,
    }),
  };
}

function useMarketSummaries({
  rows,
  erpCompanies,
  selectedCompanyIds,
}: Pick<ReturnType<typeof useItemMarketAnalysisData>, "rows" | "erpCompanies" | "selectedCompanyIds">) {
  const summary = useMemo(() => {
    const totals = rows.reduce(
      (acc, row) => {
        acc.importedQty += row.importedQty;
        acc.soldQty += row.soldQty;
        acc.revenue += row.revenue;
        acc.profit += row.profit;
        return acc;
      },
      { importedQty: 0, soldQty: 0, revenue: 0, profit: 0 }
    );

    return {
      itemCount: new Set(rows.map((row) => normalizeItemCode(row.code) || `ID:${row.companyId}:${row.stockItemId}`))
        .size,
      ...totals,
      marginPct: totals.revenue === 0 ? 0 : (totals.profit / totals.revenue) * 100,
    };
  }, [rows]);

  const selectedCompanyNames = useMemo(
    () => erpCompanies.filter((company) => selectedCompanyIds.includes(company.id)),
    [erpCompanies, selectedCompanyIds]
  );

  const companySummaries = useMemo(
    () =>
      selectedCompanyNames.map((company) => {
        const companyRows = rows.filter((row) => row.companyId === company.id);
        const totals = companyRows.reduce(
          (acc, row) => {
            acc.importedQty += row.importedQty;
            acc.soldQty += row.soldQty;
            acc.revenue += row.revenue;
            acc.profit += row.profit;
            return acc;
          },
          { importedQty: 0, soldQty: 0, revenue: 0, profit: 0 }
        );
        return {
          companyId: company.id,
          companyCode: company.code,
          companyName: company.name,
          itemCount: companyRows.length,
          ...totals,
          marginPct: totals.revenue === 0 ? 0 : (totals.profit / totals.revenue) * 100,
        };
      }),
    [rows, selectedCompanyNames]
  );

  const topProfitCompanyByItem = useMemo(() => getTopProfitCompanyByItem(rows), [rows]);

  const groupedRows = useMemo(() => groupMarketRows(rows), [rows]);
  return { summary, selectedCompanyNames, companySummaries, topProfitCompanyByItem, groupedRows };
}
