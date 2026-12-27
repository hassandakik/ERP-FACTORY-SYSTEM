// Extracted from ./SalesReportLegacy.tsx: state, queries and handlers for SalesReport.
import { formatDatePattern } from "@/lib/format/dates";
import { useMemo, useEffect } from "react";
import { useUsdReportProjection } from "@/hooks/use-usd-report-projection";
import { hasAnyOpenDialog } from "@/hooks/use-escape-back";
import { useQuery } from "@tanstack/react-query";
import { getDefaultPeriodValue } from "@/components/ui/period-filter";
import { parseISO } from "date-fns";
import type { DailySummary, SalesCogsReconciliation } from "../salesreportlegacy/types";
import { EMPTY_SALES_REPORT_TOTALS, fetchSalesReportRows } from "@/lib/salesReportBandwidthClient";
import { exportSalesReportExcel } from "../salesreportlegacy/exportExcel";
import { type SalesReportFilterControlsProps } from "../salesreportlegacy/SalesReportFilterControls";
import { useSalesReportLegacyData } from "./useSalesReportLegacyData";
import { salesReportText } from "@/i18n/catalog/sales-report";

export function useSalesReportLegacyModel() {
  const projection = useUsdReportProjection();
  const salesReportLegacyData = useSalesReportLegacyData();
  const {
    selectedCompany,
    periodFilter,
    setPeriodFilter,
    selectedLocations,
    setSelectedLocations,
    selectedStockGroups,
    setSelectedStockGroups,
    searchTerm,
    setSearchTerm,
    grouping,
    setGrouping,
    profitFilter,
    setProfitFilter,
    mergeView,
    setMergeView,
    isMultiCompanyMode,
    setIsMultiCompanyMode,
    selectedCompanies,
    setSelectedCompanies,
    selectedRowDate,
    setSelectedRowDate,
    toast,
    formatDisplayDate,
    formatAmount,
    locations,
    stockGroups,
    selectedStockGroupNames,
    singleCompanyRawUrl,
    multiCompanyRawUrl,
    singleCompanySummary,
    isLoadingSingle,
    isErrorSingle,
    refetchSingle,
    allCompaniesSummary,
    isLoadingMulti,
    isErrorMulti,
    refetchMulti,
    singleSummaryUrl,
    multiSummaryUrl,
  } = salesReportLegacyData;

  const activeSummary = isMultiCompanyMode ? allCompaniesSummary : singleCompanySummary;
  const isLoading = isMultiCompanyMode ? isLoadingMulti : isLoadingSingle;
  const isError = isMultiCompanyMode ? isErrorMulti : isErrorSingle;
  const refetchReport = isMultiCompanyMode ? refetchMulti : refetchSingle;

  const filteredGroupedData = useMemo<DailySummary[]>(
    () =>
      (activeSummary?.groups ?? []).map((group) => ({
        ...group,
        displayDate:
          grouping === "daily"
            ? formatDisplayDate(parseISO(group.dateKey))
            : grouping === "monthly"
              ? formatDatePattern(parseISO(`${group.dateKey}-01`), "MMMM yyyy")
              : group.dateKey,
      })),
    [activeSummary?.groups, grouping, formatDisplayDate]
  );
  const groupedData = filteredGroupedData;
  const totals = activeSummary?.totals ?? EMPTY_SALES_REPORT_TOTALS;
  const companyFilterOptions = useMemo<[string, string][]>(
    () =>
      isMultiCompanyMode ? (allCompaniesSummary?.companies ?? []).map((company) => [company.code, company.name]) : [],
    [isMultiCompanyMode, allCompaniesSummary?.companies]
  );

  const isAllTimeReconciliationView =
    selectedCompany?.companyType !== "retail" &&
    !isMultiCompanyMode &&
    !periodFilter.fromDate &&
    !periodFilter.toDate &&
    selectedLocations.length === 0 &&
    selectedStockGroups.length === 0 &&
    !searchTerm &&
    profitFilter === "all";

  const { data: cogsReconciliation } = useQuery<SalesCogsReconciliation>({
    queryKey: ["/api/sales-report/cogs-reconciliation"],
    enabled: isAllTimeReconciliationView,
    staleTime: 30_000,
    refetchOnWindowFocus: false,
  });

  const handleClearFilters = () => {
    setPeriodFilter(getDefaultPeriodValue("today"));
    setSelectedLocations([]);
    setSelectedStockGroups([]);
    setSearchTerm("");
    setProfitFilter("all");
    setSelectedCompanies([]);
  };

  // The primary Cost Profit KPI always equals recorded sales minus recorded COGS.
  // The separate inventory-based reconciliation is a diagnostic, not a replacement
  // for the booked profit (especially while historical source coverage is partial).
  const displayedCostProfit = totals.costProfit;

  // Declared after handleClearFilters: the build-time bandwidth transform
  // replaces the block that ends there. Counts what "Clear filters" resets;
  // grouping, merge and company scope are view options.
  const salesReportActiveFilterCount = [
    selectedCompanies.length > 0,
    selectedLocations.length > 0,
    selectedStockGroups.length > 0,
    profitFilter !== "all",
  ].filter(Boolean).length;

  const salesReportFilterControls: SalesReportFilterControlsProps = {
    periodFilter,
    setPeriodFilter,
    isMultiCompanyMode,
    setIsMultiCompanyMode,
    companyFilterOptions,
    selectedCompanies,
    setSelectedCompanies,
    grouping,
    setGrouping,
    profitFilter,
    setProfitFilter,
    mergeView,
    setMergeView,
    locations,
    selectedLocations,
    setSelectedLocations,
    stockGroups,
    selectedStockGroups,
    setSelectedStockGroups,
  };

  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      if (e.key === "ArrowDown" || e.key === "ArrowUp") {
        if (hasAnyOpenDialog()) return;
        const tag = (document.activeElement?.tagName || "").toLowerCase();
        if (["input", "textarea", "select"].includes(tag)) return;
        if (filteredGroupedData.length === 0) return;
        e.preventDefault();
        setSelectedRowDate((prev) => {
          const idx = prev ? filteredGroupedData.findIndex((g) => g.date === prev) : -1;
          if (e.key === "ArrowDown") {
            return filteredGroupedData[idx < filteredGroupedData.length - 1 ? idx + 1 : 0].date;
          } else {
            return filteredGroupedData[idx > 0 ? idx - 1 : filteredGroupedData.length - 1].date;
          }
        });
      }
    };
    window.addEventListener("keydown", handler);
    return () => window.removeEventListener("keydown", handler);
  }, [filteredGroupedData, setSelectedRowDate]);

  useEffect(() => {
    if (!selectedRowDate) return;
    const el = document.querySelector(`[data-testid="row-sale-${selectedRowDate}"]`);
    if (el) el.scrollIntoView({ block: "nearest", behavior: "auto" });
  }, [selectedRowDate]);

  const handleRowClick = (summary: DailySummary) => {
    setSelectedRowDate(summary.date);
    const params = salesReportDetailParams(summary, {
      grouping,
      selectedLocations,
      selectedStockGroups,
      isMultiCompanyMode,
      selectedStockGroupNames,
      searchTerm,
      selectedCompanies,
    });
    window.open(`/sales-report/detail?${params.toString()}`, "_blank");
  };

  const handleExportExcel = async () => {
    try {
      const salesData = await fetchSalesReportRows(isMultiCompanyMode ? multiCompanyRawUrl : singleCompanyRawUrl);
      await exportSalesReportExcel(salesData, projection);
    } catch (error: unknown) {
      toast({
        title: salesReportText("sales-report.exportFailed"),
        description: error instanceof Error ? error.message : salesReportText("sales-report.theDetailedSalesRows"),
        variant: "destructive",
      });
    }
  };

  const handleExportPDF = () => {
    window.print();
  };

  const reportSearch = { periodFilter, setPeriodFilter, searchTerm, setSearchTerm };
  return {
    reportScopeKey: isMultiCompanyMode ? multiSummaryUrl : singleSummaryUrl,
    selectedCompany,
    ...reportSearch,
    selectedLocations,
    selectedStockGroups,
    grouping,
    profitFilter,
    isMultiCompanyMode,
    selectedCompanies,
    selectedRowDate,
    formatAmount,
    isLoading,
    isError,
    refetchReport,
    filteredGroupedData,
    groupedData,
    totals,
    isAllTimeReconciliationView,
    cogsReconciliation,
    handleClearFilters,
    displayedCostProfit,
    salesReportActiveFilterCount,
    salesReportFilterControls,
    handleRowClick,
    handleExportExcel,
    handleExportPDF,
  };
}

export type SalesReportLegacyModel = ReturnType<typeof useSalesReportLegacyModel>;

function salesReportDetailParams(
  summary: DailySummary,
  {
    grouping,
    selectedLocations,
    selectedStockGroups,
    isMultiCompanyMode,
    selectedStockGroupNames,
    searchTerm,
    selectedCompanies,
  }: Pick<
    ReturnType<typeof useSalesReportLegacyData>,
    | "grouping"
    | "selectedLocations"
    | "selectedStockGroups"
    | "isMultiCompanyMode"
    | "selectedStockGroupNames"
    | "searchTerm"
    | "selectedCompanies"
  >
) {
  const params = new URLSearchParams();
  params.set("displayDate", summary.displayDate);
  params.set("grouping", grouping);
  // Always use the clean dateKey (not the compound group key) for API date params
  const dk = summary.dateKey;
  if (grouping === "daily") {
    params.set("startDate", dk);
    params.set("endDate", dk);
  } else if (grouping === "monthly") {
    const [y, m] = dk.split("-").map(Number);
    const start = `${dk}-01`;
    const lastDay = new Date(y, m, 0).getDate();
    const end = `${dk}-${String(lastDay).padStart(2, "0")}`;
    params.set("startDate", start);
    params.set("endDate", end);
  } else {
    params.set("startDate", `${dk}-01-01`);
    params.set("endDate", `${dk}-12-31`);
  }
  if (selectedLocations.length === 1) params.set("locationId", selectedLocations[0]);
  if (selectedStockGroups.length === 1) {
    if (isMultiCompanyMode && selectedStockGroupNames.length === 1) {
      params.set("stockGroupName", selectedStockGroupNames[0]);
    } else {
      params.set("stockGroupId", selectedStockGroups[0]);
    }
  }
  if (searchTerm) params.set("searchTerm", searchTerm);
  // Merged rows contain both credit and cash — omit the param so detail shows all
  if (!summary.hasMixedSales) {
    params.set("isCreditSale", summary.isCreditSale ? "true" : "false");
  }
  if (isMultiCompanyMode) {
    params.set("allCompanies", "true");
    if (selectedCompanies.length > 0) params.set("companyFilter", selectedCompanies.join(","));
  }
  return params;
}
