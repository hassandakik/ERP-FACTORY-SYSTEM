// Extracted from ./useAnalyticsLegacyProfitAndLoss.ts
import { useFactoryCustomerOrders } from "./useFactoryCustomerOrders";
import { useEffect, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { apiRequest } from "@/lib/queryClient";
import type { ContainerData, FactoryPosSummary } from "./types";
import { useAnalyticsLegacySalesData } from "./useAnalyticsLegacySalesData";

export function useAnalyticsLegacyStockAndContainers({
  activeSection,
  appMode,
  containerPeriodFilter,
  periodFilter,
  reportAllCompanies,
  reportContainerStatus,
  selectedCompany,
}: Pick<
  ReturnType<typeof useAnalyticsLegacySalesData>,
  | "activeSection"
  | "appMode"
  | "containerPeriodFilter"
  | "periodFilter"
  | "reportAllCompanies"
  | "reportContainerStatus"
  | "selectedCompany"
>) {
  // Fetch user's accessible companies for the Container Report company filter
  const { data: userCompanies = [] } = useQuery<{ companyId: number; companyName: string }[]>({
    queryKey: ["/api/user/companies"],
    queryFn: async () => {
      const res = await fetch("/api/user/companies", { credentials: "include" });
      if (!res.ok) return [];
      return res.json();
    },
  });

  // Fetch container report
  const buildContainerUrl = () => {
    const params = new URLSearchParams();
    if (containerPeriodFilter.fromDate) params.append("startDate", containerPeriodFilter.fromDate);
    if (containerPeriodFilter.toDate) params.append("endDate", containerPeriodFilter.toDate);
    // supplier filtering is done client-side so multi-select works without extra API params
    // Status is always set (Offloaded or OTW)
    params.append("status", reportContainerStatus);
    if (reportAllCompanies === "all") {
      params.append("allCompanies", "true");
    } else {
      params.append("specificCompanyId", reportAllCompanies);
    }
    return `/api/reports/containers?${params}`;
  };

  const {
    data: containerData,
    isLoading: loadingContainers,
    refetch: refetchContainers,
  } = useQuery<ContainerData>({
    queryKey: [buildContainerUrl(), selectedCompany?.id],
    queryFn: async ({ queryKey }) => {
      const response = await apiRequest("GET", queryKey[0] as string);
      return response.json();
    },
    enabled: !!selectedCompany && appMode !== "factory" && activeSection === "containers",
  });

  // ── Factory Analytics Queries ───────────────────────────────────────────
  const [factoryOrderPage, setFactoryOrderPage] = useState(1);
  const [factoryOrderStatus, setFactoryOrderStatus] = useState("VERIFIED_FINALIZED");
  const [factoryOrderDestination, setFactoryOrderDestination] = useState("all");
  const [factoryOrderIncludeCharges, setFactoryOrderIncludeCharges] = useState(false);

  // The page-level PeriodFilter is the single date control for factory sales analytics.
  // Reset pagination whenever the selected period changes so a narrower range never
  // leaves the table stranded on a page that no longer exists.
  useEffect(() => {
    setFactoryOrderPage(1);
  }, [periodFilter.fromDate, periodFilter.toDate]);

  // A different company, period or status can have entirely different destinations.
  useEffect(() => {
    setFactoryOrderDestination("all");
  }, [selectedCompany?.id, periodFilter.fromDate, periodFilter.toDate, factoryOrderStatus]);

  const buildFactorySalesUrl = (base: string) => {
    const params = new URLSearchParams();
    if (periodFilter.fromDate) params.append("startDate", periodFilter.fromDate);
    if (periodFilter.toDate) params.append("endDate", periodFilter.toDate);
    const qs = params.toString();
    return qs ? `${base}?${qs}` : base;
  };

  const {
    data: factoryCustomerOrderAnalytics,
    isLoading: loadingFactoryCustomerOrders,
    isError: factoryCustomerOrderAnalyticsError,
    pager: factoryOrderPager,
  } = useFactoryCustomerOrders({
    companyId: selectedCompany?.id,
    enabled: !!selectedCompany && appMode === "factory" && activeSection === "sales",
    fromDate: periodFilter.fromDate,
    toDate: periodFilter.toDate,
    status: factoryOrderStatus,
    destination: factoryOrderDestination,
    includeCharges: factoryOrderIncludeCharges,
    page: factoryOrderPage,
    setPage: setFactoryOrderPage,
  });

  const { data: factoryPosSummary, isLoading: loadingFactoryPos } = useQuery<FactoryPosSummary>({
    queryKey: ["/api/factory/analytics/pos-summary", selectedCompany?.id, periodFilter.fromDate, periodFilter.toDate],
    queryFn: async () => {
      const res = await apiRequest("GET", buildFactorySalesUrl("/api/factory/analytics/pos-summary"));
      return res.json();
    },
    enabled: !!selectedCompany && appMode === "factory" && activeSection === "sales",
  });

  // Expense cards are period activity, not as-of closing ledger balances.
  // Their dedicated drill-downs also stay pinned to the Factory company.
  const showingExpensePeriod = ["expenses", "direct-expenses", "indirect-expenses"].includes(activeSection);
  return {
    userCompanies,
    containerData,
    loadingContainers,
    refetchContainers,
    factoryOrderPager,
    setFactoryOrderPage,
    factoryOrderStatus,
    setFactoryOrderStatus,
    factoryOrderDestination,
    setFactoryOrderDestination,
    factoryOrderIncludeCharges,
    setFactoryOrderIncludeCharges,
    factoryCustomerOrderAnalytics,
    factoryCustomerOrderAnalyticsError,
    loadingFactoryCustomerOrders,
    factoryPosSummary,
    loadingFactoryPos,
    showingExpensePeriod,
  };
}
