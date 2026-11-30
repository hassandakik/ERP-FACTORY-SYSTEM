// Extracted from ./useAnalyticsLegacy.tsx to keep that module under the source-size cap.
import { useQuery } from "@tanstack/react-query";
import type { LocationSales, POSTransaction } from "./types";
import { useAnalyticsLegacyFilters } from "./useAnalyticsLegacyFilters";

export function useAnalyticsLegacySalesData() {
  const filterState = useAnalyticsLegacyFilters();
  const {
    formatDisplayDate,
    appMode,
    modeApiRequest,
    selectedCompany,
    toast,
    formatAmount,
    navigate,
    myErpPages,
    selectedPeriod,
    setSelectedPeriod,
    rangeStart,
    setRangeStart,
    rangeEnd,
    setRangeEnd,
    detailsPeriod,
    setDetailsPeriod,
    periodFilter,
    setPeriodFilter,
    selectedLocationForDetails,
    setSelectedLocationForDetails,
    expandedAccounts,
    setExpandedAccounts,
    reportStartDate,
    setReportStartDate,
    reportEndDate,
    setReportEndDate,
    reportLocationId,
    setReportLocationId,
    reportStockGroupId,
    setReportStockGroupId,
    reportSupplierIds,
    setReportSupplierIds,
    reportContainerStatus,
    setReportContainerStatus,
    reportAllCompanies,
    setReportAllCompanies,
    containerPeriodFilter,
    setContainerPeriodFilter,
    containerCompanyInitialized,
    openingStockLocationId,
    setOpeningStockLocationId,
    expandedStockGroups,
    setExpandedStockGroups,
    stockGroupItems,
    setStockGroupItems,
    expandedNetProfitSections,
    setExpandedNetProfitSections,
    plStartDate,
    plEndDate,
    balStartDate,
    balEndDate,
    expandedCustomerRows,
    setExpandedCustomerRows,
    activeSection,
    setActiveSection,
    sidebarGroups,
    handleOpeningStockLocationChange,
    accounts,
    accountsLoading,
  } = filterState;

  // Fetch sales data
  const getDateRange = () => {
    const today = new Date();
    let startDate = "";
    let endDate = today.toLocaleDateString("en-CA");
    if (selectedPeriod === "today") {
      startDate = endDate;
    } else if (selectedPeriod === "month") {
      const firstDayOfMonth = new Date(today.getFullYear(), today.getMonth(), 1);
      const lastDayOfMonth = new Date(today.getFullYear(), today.getMonth() + 1, 0);
      startDate = firstDayOfMonth.toLocaleDateString("en-CA");
      endDate = lastDayOfMonth.toLocaleDateString("en-CA");
    } else if (selectedPeriod === "year") {
      const firstDayOfYear = new Date(today.getFullYear(), 0, 1);
      startDate = firstDayOfYear.toLocaleDateString("en-CA");
    } else if (selectedPeriod === "range") {
      if (!rangeStart || !rangeEnd) return {};
      return { startDate: rangeStart, endDate: rangeEnd };
    }
    return selectedPeriod === "all" ? {} : { startDate, endDate };
  };

  const dateRange = getDateRange();
  const { data: salesData = [], isLoading: salesLoading } = useQuery<LocationSales[]>({
    queryKey: ["/api/financial/sales", selectedCompany?.id, dateRange],
    queryFn: async () => {
      const params = new URLSearchParams(dateRange as Record<string, string>);
      const response = await fetch(`/api/financial/sales?${params}`, {
        credentials: "include",
      });
      if (!response.ok) throw new Error("Failed to fetch sales data");
      return response.json();
    },
    enabled: !!selectedCompany,
  });

  // Fetch detail transactions
  const getDetailsDateRange = () => {
    const today = new Date();
    let startDate = "";
    let endDate = today.toLocaleDateString("en-CA");
    if (detailsPeriod === "today") {
      startDate = endDate;
    } else if (detailsPeriod === "month") {
      const firstDayOfMonth = new Date(today.getFullYear(), today.getMonth(), 1);
      const lastDayOfMonth = new Date(today.getFullYear(), today.getMonth() + 1, 0);
      startDate = firstDayOfMonth.toLocaleDateString("en-CA");
      endDate = lastDayOfMonth.toLocaleDateString("en-CA");
    } else if (detailsPeriod === "year") {
      const firstDayOfYear = new Date(today.getFullYear(), 0, 1);
      startDate = firstDayOfYear.toLocaleDateString("en-CA");
    }
    return detailsPeriod === "all" ? {} : { startDate, endDate };
  };

  const detailsDateRange = getDetailsDateRange();
  const { data: transactions = [], isLoading: transactionsLoading } = useQuery<POSTransaction[]>({
    queryKey: ["/api/financial/sales", selectedCompany?.id, selectedLocationForDetails, "transactions", detailsDateRange],
    queryFn: async () => {
      const params = new URLSearchParams(detailsDateRange as Record<string, string>);
      const response = await fetch(`/api/financial/sales/${selectedLocationForDetails}/transactions?${params}`, {
        credentials: "include",
      });
      if (!response.ok) throw new Error("Failed to fetch transactions");
      return response.json();
    },
    enabled: !!selectedLocationForDetails,
  });

  // Fetch stock movement report
  const buildStockMovementUrl = () => {
    const params = new URLSearchParams();
    if (reportStartDate) params.append("startDate", reportStartDate);
    if (reportEndDate) params.append("endDate", reportEndDate);
    if (reportLocationId && reportLocationId !== "all") params.append("locationId", reportLocationId);
    if (reportStockGroupId && reportStockGroupId !== "all") params.append("stockGroupId", reportStockGroupId);
    return `/api/reports/stock-movement?${params}`;
  };
  return {
    accounts,
    accountsLoading,
    activeSection,
    appMode,
    balEndDate,
    balStartDate,
    buildStockMovementUrl,
    containerCompanyInitialized,
    containerPeriodFilter,
    dateRange,
    detailsDateRange,
    detailsPeriod,
    expandedAccounts,
    expandedCustomerRows,
    expandedNetProfitSections,
    expandedStockGroups,
    formatAmount,
    formatDisplayDate,
    getDateRange,
    getDetailsDateRange,
    handleOpeningStockLocationChange,
    modeApiRequest,
    myErpPages,
    navigate,
    openingStockLocationId,
    periodFilter,
    plEndDate,
    plStartDate,
    rangeEnd,
    rangeStart,
    reportAllCompanies,
    reportContainerStatus,
    reportEndDate,
    reportLocationId,
    reportStartDate,
    reportStockGroupId,
    reportSupplierIds,
    salesData,
    salesLoading,
    selectedCompany,
    selectedLocationForDetails,
    selectedPeriod,
    setActiveSection,
    setContainerPeriodFilter,
    setDetailsPeriod,
    setExpandedAccounts,
    setExpandedCustomerRows,
    setExpandedNetProfitSections,
    setExpandedStockGroups,
    setOpeningStockLocationId,
    setPeriodFilter,
    setRangeEnd,
    setRangeStart,
    setReportAllCompanies,
    setReportContainerStatus,
    setReportEndDate,
    setReportLocationId,
    setReportStartDate,
    setReportStockGroupId,
    setReportSupplierIds,
    setSelectedLocationForDetails,
    setSelectedPeriod,
    setStockGroupItems,
    sidebarGroups,
    stockGroupItems,
    toast,
    transactions,
    transactionsLoading,
  };
}
