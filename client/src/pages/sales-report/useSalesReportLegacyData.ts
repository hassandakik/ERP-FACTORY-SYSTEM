// Extracted from ./SalesReportLegacyModel.ts
import { useState, useMemo, useEffect } from "react";
import { useQuery } from "@tanstack/react-query";
import { PeriodFilterValue } from "@/components/ui/period-filter";
import { getInitialSalesReportGroups, getInitialSalesReportPeriod } from "./salesReportInitialState";
import { useDateJump } from "@/hooks/use-date-jump";
import { useToast } from "@/hooks/use-toast";
import { useCompany } from "@/contexts/CompanyContext";
import { useDateFormat } from "@/contexts/DateFormatContext";
import { useCurrencyContext } from "@/contexts/CurrencyContext";
import type { GroupingType, ProfitFilter } from "../salesreportlegacy/types";
import { fetchSalesReportSummary, type SalesReportSummaryResponse } from "@/lib/salesReportBandwidthClient";
import { useSalesReportDateKeyboard } from "../salesreportlegacy/useSalesReportDateKeyboard";
import type { ApiListRow } from "@shared/apiTypes";
import { API } from "@/lib/api/endpoints";

export function useSalesReportLegacyData() {
  const { selectedCompany } = useCompany();
  const [periodFilter, setPeriodFilter] = useState<PeriodFilterValue>(getInitialSalesReportPeriod);
  useDateJump((date) => setPeriodFilter({ fromDate: date, toDate: date, preset: "custom" }));

  useSalesReportDateKeyboard(setPeriodFilter);

  const [selectedLocations, setSelectedLocations] = useState<string[]>([]);
  const [selectedStockGroups, setSelectedStockGroups] = useState<string[]>(getInitialSalesReportGroups);
  const [searchTerm, setSearchTerm] = useState("");
  const [debouncedSearchTerm, setDebouncedSearchTerm] = useState("");
  const [grouping, setGrouping] = useState<GroupingType>("daily");
  const [profitFilter, setProfitFilter] = useState<ProfitFilter>("all");
  const [mergeView, setMergeView] = useState(false);
  const [isMultiCompanyMode, setIsMultiCompanyMode] = useState(false);
  const [selectedCompanies, setSelectedCompanies] = useState<string[]>([]);
  const [selectedRowDate, setSelectedRowDate] = useState<string | null>(null);
  const { toast } = useToast();
  const { formatDisplayDate } = useDateFormat();
  const { formatAmount } = useCurrencyContext();

  useEffect(() => {
    const timer = window.setTimeout(() => setDebouncedSearchTerm(searchTerm.trim()), 350);
    return () => window.clearTimeout(timer);
  }, [searchTerm]);

  // Fetch locations
  const { data: locations = [] } = useSalesReportQuery();

  // Fetch stock groups
  const { data: stockGroups = [] } = useQuery<ApiListRow[]>({
    queryKey: [API.stockGroups.list.path],
  });

  // Resolve selected group names (for multi-company query)
  const selectedStockGroupNames = useSelectedGroupNames(stockGroups, selectedStockGroups);
  // Wave 4 heavy-read path: the interactive list requests only SQL-aggregated
  // summary rows. Raw sale lines are fetched only for explicit export/drill-down.
  const singleSummaryParams = new URLSearchParams();
  if (periodFilter.fromDate) singleSummaryParams.set("startDate", periodFilter.fromDate);
  if (periodFilter.toDate) singleSummaryParams.set("endDate", periodFilter.toDate);
  singleSummaryParams.set("grouping", grouping);
  singleSummaryParams.set("mergeView", String(mergeView));
  singleSummaryParams.set("profitFilter", profitFilter);
  if (debouncedSearchTerm) singleSummaryParams.set("search", debouncedSearchTerm);
  if (selectedLocations.length > 0) singleSummaryParams.set("locationIds", selectedLocations.join(","));
  if (selectedStockGroups.length > 0) singleSummaryParams.set("stockGroupIds", selectedStockGroups.join(","));
  const singleSummaryUrl = `/api/sales-report/summary?${singleSummaryParams.toString()}`;

  const multiSummaryParams = new URLSearchParams();
  if (periodFilter.fromDate) multiSummaryParams.set("startDate", periodFilter.fromDate);
  if (periodFilter.toDate) multiSummaryParams.set("endDate", periodFilter.toDate);
  multiSummaryParams.set("grouping", grouping);
  multiSummaryParams.set("mergeView", String(mergeView));
  multiSummaryParams.set("profitFilter", profitFilter);
  if (debouncedSearchTerm) multiSummaryParams.set("search", debouncedSearchTerm);
  if (selectedCompanies.length > 0) multiSummaryParams.set("companyFilter", selectedCompanies.join(","));
  if (selectedStockGroupNames.length > 0) {
    multiSummaryParams.set("stockGroupNames", JSON.stringify(selectedStockGroupNames));
  }
  const multiSummaryUrl = `/api/dashboard/sales-report-all/summary?${multiSummaryParams.toString()}`;

  const singleRawParams = new URLSearchParams();
  if (periodFilter.fromDate) singleRawParams.set("startDate", periodFilter.fromDate);
  if (periodFilter.toDate) singleRawParams.set("endDate", periodFilter.toDate);
  const singleCompanyRawUrl = singleRawParams.toString()
    ? `/api/sales-report?${singleRawParams.toString()}`
    : "/api/sales-report";

  const multiRawParams = new URLSearchParams();
  if (periodFilter.fromDate) multiRawParams.set("startDate", periodFilter.fromDate);
  if (periodFilter.toDate) multiRawParams.set("endDate", periodFilter.toDate);
  if (selectedCompanies.length > 0) multiRawParams.set("companyFilter", selectedCompanies.join(","));
  if (selectedStockGroupNames.length > 0) multiRawParams.set("stockGroupName", selectedStockGroupNames[0]);
  const multiCompanyRawUrl = multiRawParams.toString()
    ? `/api/dashboard/sales-report-all?${multiRawParams.toString()}`
    : "/api/dashboard/sales-report-all";

  const {
    data: singleCompanySummary,
    isLoading: isLoadingSingle,
    isError: isErrorSingle,
    refetch: refetchSingle,
  } = useQuery<SalesReportSummaryResponse>({
    queryKey: [singleSummaryUrl],
    queryFn: () => fetchSalesReportSummary(singleSummaryUrl),
    enabled: !isMultiCompanyMode,
    staleTime: 60_000,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
    placeholderData: (previous) => previous,
  });

  const {
    data: allCompaniesSummary,
    isLoading: isLoadingMulti,
    isError: isErrorMulti,
    refetch: refetchMulti,
  } = useQuery<SalesReportSummaryResponse>({
    queryKey: [multiSummaryUrl],
    queryFn: () => fetchSalesReportSummary(multiSummaryUrl),
    enabled: isMultiCompanyMode,
    staleTime: 60_000,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
    placeholderData: (previous) => previous,
  });
  const reportFilters = {
    periodFilter,
    setPeriodFilter,
    selectedLocations,
    setSelectedLocations,
    selectedStockGroups,
    setSelectedStockGroups,
  };
  return {
    singleSummaryUrl,
    multiSummaryUrl,
    selectedCompany,
    ...reportFilters,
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
  };
}

function useSalesReportQuery() {
  return useQuery<ApiListRow[]>({
    queryKey: [API.locations.list.path],
  });
}

function useSelectedGroupNames(stockGroups: ApiListRow[], selectedStockGroups: string[]) {
  return useMemo(
    () => stockGroups.filter((g) => selectedStockGroups.includes(String(g.id))).map((g) => g.name as string),
    [stockGroups, selectedStockGroups]
  );
}
