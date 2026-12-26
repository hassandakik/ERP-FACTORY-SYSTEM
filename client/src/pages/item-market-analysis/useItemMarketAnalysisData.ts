// Extracted from ./itemMarketAnalysisModel.ts
import { hasRolePermission } from "@shared/accessControlV2RolePermissions";
import { useEffect, useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useToolbarColumnRules } from "@/pages/stock-ledger/useToolbarColumnRules";
import { itemMarketColumns } from "./itemMarketAnalysisColumns";
import { erpCompanyDataKey } from "@/erp-core/erpData";
import { useToast } from "@/hooks/use-toast";
import { getDefaultPeriodValue, type PeriodFilterValue } from "@/components/ui/period-filter";
import { useCompany } from "@/contexts/CompanyContext";
import { useCurrencyContext } from "@/contexts/CurrencyContext";
import {
  normalizeItemCode,
  matchesProfitDirection,
  type MarketResponse,
  type ProfitDirectionFilter,
  type MarketRow,
} from "./itemMarketAnalysisParts";
import { valueMarketRow } from "./itemMarketAnalysisValuation";
import { useKnownStockGroups } from "./useKnownStockGroups";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { itemMarketAnalysisCatalog } from "@/i18n/catalog/item-market-analysis";

export function useItemMarketAnalysisData() {
  const { t } = useModuleTranslation(itemMarketAnalysisCatalog);
  const { selectedCompany, companies } = useCompany();
  const { formatAmount } = useCurrencyContext();
  const { toast } = useToast();
  const [isExporting, setIsExporting] = useState(false);
  const [period, setPeriod] = useState<PeriodFilterValue>(() => getDefaultPeriodValue("all_time"));
  const [search, setSearch] = useState("");
  const [debouncedSearch, setDebouncedSearch] = useState("");
  const [selectedStockGroupNames, setSelectedStockGroupNames] = useState<string[]>([]);
  const [stockGroupPopoverOpen, setStockGroupPopoverOpen] = useState(false);
  const [profitDirection, setProfitDirection] = useState<ProfitDirectionFilter>("all");
  const [selectedCompanyIds, setSelectedCompanyIds] = useState<number[]>([]);
  const [companyPopoverOpen, setCompanyPopoverOpen] = useState(false);
  const [expandedItemCode, setExpandedItemCode] = useState<string | null>(null);
  const [expandedSalePriceKey, setExpandedSalePriceKey] = useState<string | null>(null);
  const [visibleRowCount, setVisibleRowCount] = useState(250);
  const [includeOffloadingCost, setIncludeOffloadingCost] = useState(false);

  useEffect(() => {
    const timer = window.setTimeout(() => setDebouncedSearch(search.trim()), 300);
    return () => window.clearTimeout(timer);
  }, [search]);

  useEffect(() => {
    setSelectedStockGroupNames([]);
    setProfitDirection("all");
    setExpandedItemCode(null);
    setExpandedSalePriceKey(null);
    setSelectedCompanyIds(selectedCompany?.id ? [selectedCompany.id] : []);
  }, [selectedCompany?.id]);

  const erpCompanies = useMemo(
    () =>
      companies.filter((company) => company.companyType === "erp" && !hasRolePermission(company.role, "pos.terminal")),
    [companies]
  );

  const multiCompany = selectedCompanyIds.length > 1;

  const { toggleCompany, toggleStockGroup } = buildToggleStockGroup(
    setSelectedCompanyIds,
    setExpandedItemCode,
    setExpandedSalePriceKey,
    setSelectedStockGroupNames
  );

  const queryUrl = useMemo(() => {
    const params = new URLSearchParams();
    if (period.fromDate) params.set("startDate", period.fromDate);
    if (period.toDate) params.set("endDate", period.toDate);
    if (debouncedSearch) params.set("search", debouncedSearch);
    if (selectedStockGroupNames.length > 0) params.set("stockGroupNames", selectedStockGroupNames.join(","));
    if (selectedCompanyIds.length > 0) params.set("companyIds", selectedCompanyIds.join(","));
    return `/api/reports/item-market-analysis?${params.toString()}`;
  }, [period, debouncedSearch, selectedStockGroupNames, selectedCompanyIds]);

  const { data, isLoading, isFetching, isError, error, refetch } = useQuery<MarketResponse, Error>({
    queryKey: erpCompanyDataKey(queryUrl, selectedCompany?.id, selectedCompanyIds),
    enabled: selectedCompany?.companyType === "erp" && selectedCompanyIds.length > 0,
    staleTime: 5 * 60_000,
    gcTime: 15 * 60_000,
    refetchOnWindowFocus: false,
  });

  useEffect(() => {
    setVisibleRowCount(250);
    setExpandedItemCode(null);
    setExpandedSalePriceKey(null);
  }, [queryUrl, profitDirection, multiCompany, includeOffloadingCost]);

  // Sales Report's all-time KPI uses a company-wide stock/COGS reconciliation,
  // not the modeled per-item purchase cost. Only compare unfiltered views.
  const comparableToSalesReport =
    selectedCompanyIds.length === 1 &&
    selectedCompanyIds[0] === selectedCompany?.id &&
    !period.fromDate &&
    !period.toDate &&
    !debouncedSearch &&
    selectedStockGroupNames.length === 0 &&
    profitDirection === "all";
  const { data: salesReportReconciliation } = useQuery<{
    totalSales: number;
    adjustedCostProfit: number;
  }>({
    queryKey: erpCompanyDataKey("/api/sales-report/cogs-reconciliation", selectedCompany?.id),
    enabled: comparableToSalesReport,
    staleTime: 30_000,
    refetchOnWindowFocus: false,
  });

  const rawRows = useMemo(() => data?.rows ?? [], [data?.rows]);
  const stockGroups = useKnownStockGroups(data?.stockGroups, selectedCompany?.id);

  const baseRows = useMemo(() => buildBaseRows(rawRows, includeOffloadingCost), [rawRows, includeOffloadingCost]);

  // In multi-company mode, filter by the combined profit for the item code so
  // expanding a kept item still shows every selected company's contribution.
  const combinedProfitByItemKey = useMemo(() => {
    const combined = new Map<string, number>();
    if (multiCompany && profitDirection !== "all") {
      for (const row of baseRows) {
        const itemKey = normalizeItemCode(row.code) || `ID:${row.companyId}:${row.stockItemId}`;
        combined.set(itemKey, (combined.get(itemKey) ?? 0) + row.profit);
      }
    }
    return combined;
  }, [baseRows, multiCompany, profitDirection]);

  const toolbarRows = useMemo(
    () =>
      baseRows.filter((row) => {
        if (profitDirection === "all") return true;
        if (!multiCompany) return matchesProfitDirection(row.profit, profitDirection);
        const itemKey = normalizeItemCode(row.code) || `ID:${row.companyId}:${row.stockItemId}`;
        return matchesProfitDirection(combinedProfitByItemKey.get(itemKey) ?? 0, profitDirection);
      }),
    [baseRows, combinedProfitByItemKey, multiCompany, profitDirection]
  );
  const marketColumns = useMemo(() => itemMarketColumns(multiCompany), [multiCompany]);
  const columnRules = useToolbarColumnRules(
    isLoading ? [] : toolbarRows,
    marketColumns,
    `item-market:${selectedCompany?.id ?? "none"}:${queryUrl}`,
    "item-market",
    t("item-market-analysis.marketAnalysisColumnFilters"),
    () => setVisibleRowCount(250)
  );
  const rows = isLoading ? toolbarRows : columnRules.filteredRows;

  const reportFilters = { period, setPeriod, search, setSearch, debouncedSearch };
  return {
    columnRules,
    selectedCompany,
    formatAmount,
    toast,
    isExporting,
    setIsExporting,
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
  };
}

function buildBaseRows(
  rawRows: MarketRow[],
  includeOffloadingCost: boolean
): import("./itemMarketAnalysisParts").MarketRow[] {
  return rawRows
    .map((row) => valueMarketRow(row, includeOffloadingCost))
    .sort(
      (left, right) =>
        normalizeItemCode(left.code).localeCompare(normalizeItemCode(right.code)) ||
        left.companyName.localeCompare(right.companyName)
    );
}

function buildToggleStockGroup(
  setSelectedCompanyIds: React.Dispatch<React.SetStateAction<number[]>>,
  setExpandedItemCode: React.Dispatch<React.SetStateAction<string | null>>,
  setExpandedSalePriceKey: React.Dispatch<React.SetStateAction<string | null>>,
  setSelectedStockGroupNames: React.Dispatch<React.SetStateAction<string[]>>
) {
  const toggleCompany = (companyId: number) => {
    setSelectedCompanyIds((current) => {
      if (current.includes(companyId)) {
        return current.length === 1 ? current : current.filter((id) => id !== companyId);
      }
      return [...current, companyId];
    });
    setExpandedItemCode(null);
    setExpandedSalePriceKey(null);
  };

  const toggleStockGroup = (groupName: string) => {
    setSelectedStockGroupNames((current) =>
      current.includes(groupName) ? current.filter((name) => name !== groupName) : [...current, groupName]
    );
    setExpandedItemCode(null);
    setExpandedSalePriceKey(null);
  };
  return { toggleCompany, toggleStockGroup };
}
