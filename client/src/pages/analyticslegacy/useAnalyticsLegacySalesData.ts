// Extracted from ./useAnalyticsLegacy.tsx to keep that module under the source-size cap.
import { useQuery } from "@tanstack/react-query";
import type { LocationSales, POSTransaction } from "./types";
import { useAnalyticsLegacyFilters } from "./useAnalyticsLegacyFilters";

import { toIsoLocalDate } from "@/lib/format/dates";
import { analyticsText } from "@/i18n/catalog/analytics";
export function useAnalyticsLegacySalesData() {
  const filterState = useAnalyticsLegacyFilters();
  const { selectedCompany, selectedPeriod, rangeStart, rangeEnd, detailsPeriod, selectedLocationForDetails } =
    filterState;

  // Fetch sales data
  const getDateRange = () => {
    const today = new Date();
    let startDate = "";
    let endDate = toIsoLocalDate(today);
    if (selectedPeriod === "today") {
      startDate = endDate;
    } else if (selectedPeriod === "month") {
      const firstDayOfMonth = new Date(today.getFullYear(), today.getMonth(), 1);
      const lastDayOfMonth = new Date(today.getFullYear(), today.getMonth() + 1, 0);
      startDate = toIsoLocalDate(firstDayOfMonth);
      endDate = toIsoLocalDate(lastDayOfMonth);
    } else if (selectedPeriod === "year") {
      const firstDayOfYear = new Date(today.getFullYear(), 0, 1);
      startDate = toIsoLocalDate(firstDayOfYear);
    } else if (selectedPeriod === "range") {
      if (!rangeStart || !rangeEnd) return {};
      return { startDate: rangeStart, endDate: rangeEnd };
    }
    return selectedPeriod === "all" ? {} : { startDate, endDate };
  };

  const dateRange = getDateRange();
  const {
    data: salesData = [],
    isLoading: salesLoading,
    isLoadingError: salesFailed,
    refetch: refetchSales,
  } = useQuery<LocationSales[]>({
    queryKey: ["/api/financial/sales", selectedCompany?.id, dateRange],
    queryFn: async () => {
      const params = new URLSearchParams(dateRange as Record<string, string>);
      const response = await fetch(`/api/financial/sales?${params}`, {
        credentials: "include",
      });
      if (!response.ok) throw new Error(analyticsText("analytics.failedToFetchSales"));
      return response.json();
    },
    enabled: !!selectedCompany,
  });

  // Fetch detail transactions
  const getDetailsDateRange = () => {
    const today = new Date();
    let startDate = "";
    let endDate = toIsoLocalDate(today);
    if (detailsPeriod === "today") {
      startDate = endDate;
    } else if (detailsPeriod === "month") {
      const firstDayOfMonth = new Date(today.getFullYear(), today.getMonth(), 1);
      const lastDayOfMonth = new Date(today.getFullYear(), today.getMonth() + 1, 0);
      startDate = toIsoLocalDate(firstDayOfMonth);
      endDate = toIsoLocalDate(lastDayOfMonth);
    } else if (detailsPeriod === "year") {
      const firstDayOfYear = new Date(today.getFullYear(), 0, 1);
      startDate = toIsoLocalDate(firstDayOfYear);
    }
    return detailsPeriod === "all" ? {} : { startDate, endDate };
  };

  const detailsDateRange = getDetailsDateRange();
  const {
    data: transactions = [],
    isLoading: transactionsLoading,
    isLoadingError: transactionsFailed,
    refetch: refetchTransactions,
  } = useQuery<POSTransaction[]>({
    queryKey: [
      "/api/financial/sales",
      selectedCompany?.id,
      selectedLocationForDetails,
      "transactions",
      detailsDateRange,
    ],
    queryFn: async () => {
      const params = new URLSearchParams(detailsDateRange as Record<string, string>);
      const response = await fetch(`/api/financial/sales/${selectedLocationForDetails}/transactions?${params}`, {
        credentials: "include",
      });
      if (!response.ok) throw new Error(analyticsText("analytics.failedToFetchTransactions"));
      return response.json();
    },
    enabled: !!selectedLocationForDetails,
  });

  return {
    ...filterState,
    salesData,
    salesLoading,
    salesFailed,
    refetchSales,
    transactions,
    transactionsLoading,
    transactionsFailed,
    refetchTransactions,
  };
}
