import { formatDatePattern } from "@/lib/format/dates";
import { useUsdReportProjection } from "@/hooks/use-usd-report-projection";
import { useEffect, useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { parseISO } from "date-fns";
import { getDefaultPeriodValue, type PeriodFilterValue } from "@/components/ui/period-filter";
import { useCompany } from "@/contexts/CompanyContext";
import { useCurrencyContext } from "@/contexts/CurrencyContext";
import { useDateFormat } from "@/contexts/DateFormatContext";
import { API } from "@/lib/api/endpoints";
import { defineLoadedTableColumns } from "@/hooks/useLoadedTableColumnMenus";
import { useToolbarColumnRules } from "@/pages/stock-ledger/useToolbarColumnRules";
import { type MetricKey, buildRenderValue, createComparisonMetricFormatter } from "./createComparisonMetricFormatter";
import { stockInSalesReportText, stockInSalesReportCatalog } from "@/i18n/catalog/stock-in-sales-report";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
export { type MetricKey } from "./createComparisonMetricFormatter";

export interface LocationOption {
  id: number;
  name: string;
}

export interface StockGroupOption {
  id: number;
  name: string;
}

export type GroupingType = "daily" | "monthly" | "yearly";

interface Metrics {
  stockInQty: number;
  stockInValue: number;
  stockInAvgRate: number;
  stockOutQty: number;
  totalSales: number;
  costOfSales: number;
  costProfit: number;
  avgProfitPerBale: number;
}

interface ComparisonSet {
  sideA: Metrics;
  sideB: Metrics;
  difference: Metrics;
}

export interface ComparisonRow extends ComparisonSet {
  periodKey: string;
  periodStart: string;
  periodEnd: string;
}

export interface ItemComparisonRow extends ComparisonSet {
  stockItemId: number;
  stockItemCode: string;
  stockItemName: string;
  stockGroupId: number | null;
  stockGroupName: string;
}

interface ComparisonResponse {
  generatedAt: string;
  summary: ComparisonSet;
  rows: ComparisonRow[];
  rowCount: number;
  itemRows: ItemComparisonRow[];
  itemRowCount: number;
}

const EMPTY_METRICS: Metrics = {
  stockInQty: 0,
  stockInValue: 0,
  stockInAvgRate: 0,
  stockOutQty: 0,
  totalSales: 0,
  costOfSales: 0,
  costProfit: 0,
  avgProfitPerBale: 0,
};

export const METRICS: Array<{ key: MetricKey; label: string; kind: "qty" | "money" | "rate" }> = [
  {
    key: "stockInQty",
    get label() {
      return stockInSalesReportText("stock-in-sales-report.stockInQty");
    },
    kind: "qty",
  },
  {
    key: "stockInValue",
    get label() {
      return stockInSalesReportText("stock-in-sales-report.stockInValue");
    },
    kind: "money",
  },
  {
    key: "stockInAvgRate",
    get label() {
      return stockInSalesReportText("stock-in-sales-report.averageInRate");
    },
    kind: "rate",
  },
  {
    key: "stockOutQty",
    get label() {
      return stockInSalesReportText("stock-in-sales-report.stockOutQty");
    },
    kind: "qty",
  },
  {
    key: "totalSales",
    get label() {
      return stockInSalesReportText("stock-in-sales-report.totalSales");
    },
    kind: "money",
  },
  {
    key: "costOfSales",
    get label() {
      return stockInSalesReportText("stock-in-sales-report.costOfSales");
    },
    kind: "money",
  },
  {
    key: "costProfit",
    get label() {
      return stockInSalesReportText("stock-in-sales-report.costProfit");
    },
    kind: "money",
  },
  {
    key: "avgProfitPerBale",
    get label() {
      return stockInSalesReportText("stock-in-sales-report.averageProfitBale");
    },
    kind: "rate",
  },
];

export const ITEM_PAGE_SIZE = 50;

function initialParams() {
  return new URLSearchParams(window.location.search);
}

function initialPeriodValue(params: URLSearchParams): PeriodFilterValue {
  const fromDate = params.get("startDate") || "";
  const toDate = params.get("endDate") || "";
  if (fromDate || toDate) return { fromDate, toDate, preset: "custom" };
  return getDefaultPeriodValue("all_time");
}

/*
 * /api/reports/stock-in-sales/comparison returns every matching item row for
 * both sides (itemRowCount equals the rows sent). Item, Code and Group are the
 * facets; side values and differences change with the chosen metric and include
 * cost and profit metrics, so they are not.
 */
const comparisonItemColumns = defineLoadedTableColumns(
  ["item", "code", "group"] as const,
  {
    get item() {
      return stockInSalesReportText("stock-in-sales-report.item");
    },
    get code() {
      return stockInSalesReportText("stock-in-sales-report.code");
    },
    get group() {
      return stockInSalesReportText("stock-in-sales-report.stockGroup");
    },
  },
  { item: "text", code: "text", group: "text" },
  {
    item: (row: ItemComparisonRow) => row.stockItemName.trim() || null,
    code: (row: ItemComparisonRow) => row.stockItemCode.trim() || null,
    group: (row: ItemComparisonRow) => row.stockGroupName.trim() || null,
  }
);

export function useStockInSalesReportComparisonState() {
  const { t } = useModuleTranslation(stockInSalesReportCatalog);
  const params = useMemo(initialParams, []);
  const { selectedCompany } = useCompany();
  const { formatAmount } = useCurrencyContext();
  const projection = useUsdReportProjection();
  const { formatDisplayDate } = useDateFormat();

  const [period, setPeriod] = useState<PeriodFilterValue>(() => initialPeriodValue(params));
  const [grouping, setGrouping] = useState<GroupingType>(() => {
    const value = params.get("grouping");
    return value === "daily" || value === "monthly" || value === "yearly" ? value : "yearly";
  });
  const [search, setSearch] = useState(() => params.get("search") || "");
  const [sideALocationId, setSideALocationId] = useState(() => params.get("sideALocationId") || "");
  const [sideBLocationId, setSideBLocationId] = useState(() => params.get("sideBLocationId") || "");
  const [sideAGroupIds, setSideAGroupIds] = useState<string[]>(() =>
    (params.get("sideAStockGroupIds") || "").split(",").filter(Boolean)
  );
  const [sideBGroupIds, setSideBGroupIds] = useState<string[]>(() =>
    (params.get("sideBStockGroupIds") || "").split(",").filter(Boolean)
  );
  const [itemMetric, setItemMetric] = useState<MetricKey>("costProfit");
  const [itemPage, setItemPage] = useState(1);

  const { data: locations = [] } = useQuery<LocationOption[]>({
    queryKey: [API.locations.list.path, selectedCompany?.id],
    enabled: !!selectedCompany?.id,
    staleTime: 5 * 60 * 1000,
  });
  const { data: stockGroups = [] } = useQuery<StockGroupOption[]>({
    queryKey: [API.stockGroups.list.path, selectedCompany?.id],
    enabled: !!selectedCompany?.id,
    staleTime: 5 * 60 * 1000,
  });

  const sortedLocations = useMemo(() => [...locations].sort((a, b) => a.name.localeCompare(b.name)), [locations]);
  const sortedGroups = useMemo(() => [...stockGroups].sort((a, b) => a.name.localeCompare(b.name)), [stockGroups]);

  const sideALabel = sortedLocations.find((location) => String(location.id) === sideALocationId)?.name || "Side A";
  const sideBLabel = sortedLocations.find((location) => String(location.id) === sideBLocationId)?.name || "Side B";

  const queryUrl = useMemo(() => {
    if (!sideALocationId || !sideBLocationId) return "";
    const query = new URLSearchParams({
      grouping,
      sideALocationId,
      sideBLocationId,
    });
    if (period.fromDate) query.set("startDate", period.fromDate);
    if (period.toDate) query.set("endDate", period.toDate);
    if (sideAGroupIds.length > 0) query.set("sideAStockGroupIds", sideAGroupIds.join(","));
    if (sideBGroupIds.length > 0) query.set("sideBStockGroupIds", sideBGroupIds.join(","));
    if (search.trim()) query.set("search", search.trim());
    return `/api/reports/stock-in-sales/comparison?${query.toString()}`;
  }, [period, grouping, search, sideALocationId, sideBLocationId, sideAGroupIds, sideBGroupIds]);

  useEffect(() => setItemPage(1), [queryUrl, itemMetric]);

  const { data, isLoading, isFetching, isError, error, refetch } = useQuery<ComparisonResponse, Error>({
    queryKey: [queryUrl, selectedCompany?.id, selectedCompany?.role],
    enabled: !!selectedCompany?.id && !!queryUrl,
    staleTime: 30_000,
  });

  const summary = data?.summary ?? {
    sideA: EMPTY_METRICS,
    sideB: EMPTY_METRICS,
    difference: EMPTY_METRICS,
  };

  const selectedItemMetric = METRICS.find((metric) => metric.key === itemMetric) ?? METRICS[0];
  // Item rules run on every item row before the client-side pages.
  const itemRowsComplete =
    !!data && !isLoading && !isFetching && !isError && data.itemRowCount === data.itemRows.length;
  const loadedItemRules = useToolbarColumnRules(
    itemRowsComplete ? data.itemRows : [],
    comparisonItemColumns,
    JSON.stringify([selectedCompany?.id, selectedCompany?.role, queryUrl, itemRowsComplete]),
    "stock-in-sales-comparison-items",
    t("stock-in-sales-report.itemComparisonColumnFilters"),
    () => setItemPage(1)
  );
  const itemRules = itemRowsComplete
    ? loadedItemRules
    : { ...loadedItemRules, filteredRows: isError ? [] : (data?.itemRows ?? []) };
  const itemTotalPages = Math.max(1, Math.ceil(itemRules.filteredRows.length / ITEM_PAGE_SIZE));
  const pagedItemRows = itemRules.filteredRows.slice((itemPage - 1) * ITEM_PAGE_SIZE, itemPage * ITEM_PAGE_SIZE);

  const formatMetric = createComparisonMetricFormatter(formatAmount, projection);

  const differenceClass = (value: number) => differenceTone(value);

  const formatPeriod = (row: ComparisonRow) => {
    if (grouping === "yearly") return row.periodKey;
    if (grouping === "monthly") {
      try {
        return formatDatePattern(parseISO(`${row.periodKey}-01`), "MMMM yyyy");
      } catch {
        return row.periodKey;
      }
    }
    try {
      return formatDisplayDate(parseISO(row.periodKey));
    } catch {
      return row.periodKey;
    }
  };

  const swapSides = () => {
    const oldLocationA = sideALocationId;
    const oldGroupsA = sideAGroupIds;
    setSideALocationId(sideBLocationId);
    setSideAGroupIds(sideBGroupIds);
    setSideBLocationId(oldLocationA);
    setSideBGroupIds(oldGroupsA);
  };

  const clearComparison = () => {
    setPeriod(getDefaultPeriodValue("all_time"));
    setGrouping("yearly");
    setSearch("");
    setSideALocationId("");
    setSideBLocationId("");
    setSideAGroupIds([]);
    setSideBGroupIds([]);
    setItemMetric("costProfit");
  };

  const renderValue = buildRenderValue(differenceClass, formatMetric);
  const itemPagination = { itemPage, itemTotalPages, pagedItemRows, setItemPage };
  return {
    filterScope: JSON.stringify([selectedCompany?.id, selectedCompany?.role, queryUrl]),
    itemRowsComplete,
    clearComparison,
    data,
    error,
    formatMetric,
    formatPeriod,
    grouping,
    isError,
    isFetching,
    isLoading,
    itemMetric,
    ...itemPagination,
    itemRules,
    period,
    refetch,
    renderValue,
    search,
    selectedCompany,
    selectedItemMetric,
    setGrouping,
    setItemMetric,
    setPeriod,
    setSearch,
    setSideAGroupIds,
    setSideALocationId,
    setSideBGroupIds,
    setSideBLocationId,
    sideAGroupIds,
    sideALabel,
    sideALocationId,
    sideBGroupIds,
    sideBLabel,
    sideBLocationId,
    sortedGroups,
    sortedLocations,
    summary,
    swapSides,
  };
}

function differenceTone(value: number) {
  return value > 0
    ? "text-success-soft-foreground"
    : value < 0
      ? "text-destructive-soft-foreground"
      : "text-muted-foreground";
}
