import type { SalesItem } from "./salesReportComparisonModel";
// Extracted from ./SalesReportComparison.tsx: state, queries and handlers for SalesReportComparison.
import { searchAny } from "@shared/searchNormalization";
import { defineLoadedTableColumns } from "@/hooks/useLoadedTableColumnMenus";
import { useToolbarColumnRules } from "@/pages/stock-ledger/useToolbarColumnRules";
import { useState, useMemo } from "react";
import { useLocation } from "wouter";
import { useQuery } from "@tanstack/react-query";
import { useCurrencyContext } from "@/contexts/CurrencyContext";
import { useCompany } from "@/contexts/CompanyContext";
import {
  getAiResult,
  type SalesComparisonExactResponse,
  type ItemRow,
  type ViewFilter,
} from "./salesReportComparisonModel";

import { toIsoLocalDate } from "@/lib/format/dates";
import { API } from "@/lib/api/endpoints";
import { salesReportText, salesReportCatalog } from "@/i18n/catalog/sales-report";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
/*
 * /api/dashboard/sales-report-comparison returns every item line of the
 * selected companies the user may access for the period, with no limit. Only
 * Item and Group are facets: quantity, price and profit columns belong to
 * different companies and currencies.
 */
const comparisonColumns = defineLoadedTableColumns(
  ["item", "group"] as const,
  {
    get item() {
      return salesReportText("sales-report.item");
    },
    get group() {
      return salesReportText("sales-report.group");
    },
  },
  { item: "text", group: "text" },
  {
    item: (row: ItemRow) => row.stockItemName.trim() || null,
    group: (row: ItemRow) => row.stockGroupName.trim() || null,
  }
);

export function useSalesReportComparisonModel() {
  const { t } = useModuleTranslation(salesReportCatalog);
  const [, navigate] = useLocation();
  const { formatAmount } = useCurrencyContext();
  const { companies: allCompanies } = useCompany();

  const today = toIsoLocalDate(new Date());
  const firstOfYear = toIsoLocalDate(new Date(new Date().getFullYear(), 0, 1));

  const [startDate, setStartDate] = useState(firstOfYear);
  const [endDate, setEndDate] = useState(today);
  const [selectedCodes, setSelectedCodes] = useState<string[]>([]);
  const [stockGroupFilter, setStockGroupFilter] = useState("all");
  const [viewFilter, setViewFilter] = useState<ViewFilter>("all");
  const [search, setSearch] = useState("");
  const [companyPopoverOpen, setCompanyPopoverOpen] = useState(false);

  const toggleCompany = (code: string) => {
    setSelectedCodes((prev) => (prev.includes(code) ? prev.filter((c) => c !== code) : [...prev, code]));
  };

  const queryString = useMemo(
    () => buildQueryString(startDate, endDate, selectedCodes),
    [startDate, endDate, selectedCodes]
  );

  const enabled = selectedCodes.length >= 2;

  const {
    data: comparison,
    isFetching,
    isLoading,
    isError,
    refetch,
  } = useQuery<SalesComparisonExactResponse>({
    queryKey: [
      queryString ? `/api/dashboard/sales-report-comparison?${queryString}` : "/api/dashboard/sales-report-comparison",
    ],
    enabled,
    staleTime: 60_000,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
  });
  const rawItems = useMemo(() => comparison?.rows ?? [], [comparison?.rows]);

  const { data: stockGroups = [] } = useQuery<{ id: number; name: string }[]>({
    queryKey: [API.stockGroups.list.path],
  });

  const displayCompanies = useMemo(
    () => allCompanies.filter((c) => selectedCodes.includes(c.code)),
    [allCompanies, selectedCodes]
  );

  const toolbarRows = useMemo((): ItemRow[] => {
    // Pass 1: group by barcode (stockItemCode) for cross-company matching
    const codeMap = new Map<string, ItemRow>();

    groupComparisonItems(rawItems, stockGroupFilter, codeMap);

    // Pass 2: merge rows that have the same normalised name
    // (handles the same product entered with different codes in the same company)
    const normName = (s: string) => s.toLowerCase().trim().replace(/\s+/g, " ");
    const nameMap = new Map<string, ItemRow>();

    for (const row of codeMap.values()) {
      const key = normName(row.stockItemName);
      const existing = nameMap.get(key);
      if (!existing) {
        nameMap.set(key, { ...row, byCompany: { ...row.byCompany } });
      } else {
        for (const [compCode, entry] of Object.entries(row.byCompany)) {
          if (!existing.byCompany[compCode]) {
            existing.byCompany[compCode] = { ...entry };
          } else {
            existing.byCompany[compCode].totalSales += entry.totalSales;
            existing.byCompany[compCode].totalQty += entry.totalQty;
            existing.byCompany[compCode].costProfit += entry.costProfit;
          }
        }
      }
    }

    // Pass 3: remove rows where none of the selected companies have any data
    let rows = Array.from(nameMap.values()).filter((r) => displayCompanies.some((c) => !!r.byCompany[c.code]));

    if (viewFilter === "gaining") {
      rows = rows.filter((r) => displayCompanies.some((c) => (r.byCompany[c.code]?.costProfit ?? 0) > 0));
    } else if (viewFilter === "losing") {
      rows = rows.filter((r) => displayCompanies.some((c) => (r.byCompany[c.code]?.costProfit ?? 0) < 0));
    }

    if (search.trim()) {
      rows = rows.filter((r) => searchAny(search, r.stockItemName, r.stockGroupName));
    }

    rows.sort((a, b) => a.stockItemName.localeCompare(b.stockItemName));
    return rows;
  }, [rawItems, stockGroupFilter, viewFilter, search, displayCompanies]);

  // Rules start empty for each request (period and company set) and run after
  // the group, gain/loss and search controls. Cards and the export follow the
  // visible rows, as they followed those controls before.
  const columnRules = useToolbarColumnRules(
    enabled && !isLoading ? toolbarRows : [],
    comparisonColumns,
    `sales-report-comparison:${queryString}`,
    "sales-comparison",
    t("sales-report.comparisonColumnFilters")
  );
  const tableData = enabled && !isLoading ? columnRules.filteredRows : toolbarRows;

  const fmt = (n: number) => formatAmount(n);

  const fmtQty = (n: number) => (n % 1 === 0 ? n.toFixed(0) : n.toFixed(2));

  const { fmtAvgPrice, profitCell } = buildProfitCell(fmt);

  const aiResultCell = (row: ItemRow) => {
    const verdict = getAiResult(row, displayCompanies);
    if (verdict === "—") return <span className="text-muted-foreground text-xs">—</span>;

    const isPositive = verdict.includes("EQUAL IN BOTH");
    return (
      <span className={`text-xs font-medium ${isPositive ? "text-muted-foreground" : "text-foreground"}`}>
        {verdict}
      </span>
    );
  };

  const dateRange = { startDate, setStartDate, endDate, setEndDate };
  return {
    navigate,
    allCompanies,
    ...dateRange,
    selectedCodes,
    stockGroupFilter,
    setStockGroupFilter,
    viewFilter,
    setViewFilter,
    search,
    setSearch,
    companyPopoverOpen,
    setCompanyPopoverOpen,
    toggleCompany,
    enabled,
    rawItems,
    isFetching,
    isLoading,
    isError,
    refetch,
    stockGroups,
    displayCompanies,
    tableData,
    columnRules,
    fmt,
    fmtQty,
    fmtAvgPrice,
    profitCell,
    aiResultCell,
  };
}

export type SalesReportComparisonModel = ReturnType<typeof useSalesReportComparisonModel>;

function buildQueryString(startDate: string, endDate: string, selectedCodes: string[]) {
  const p = new URLSearchParams();
  if (startDate) p.set("startDate", startDate);
  if (endDate) p.set("endDate", endDate);
  if (selectedCodes.length > 0) p.set("companyFilter", selectedCodes.join(","));
  p.set("offlineScope", "exact-v1");
  return p.toString();
}

function buildProfitCell(fmt: (n: number) => string) {
  const fmtAvgPrice = (totalSales: number, totalQty: number) => {
    if (!totalQty) return "—";
    return fmt(totalSales / totalQty);
  };

  const profitCell = (profit: number) => {
    if (profit === 0) return <span className="text-muted-foreground text-xs font-mono">—</span>;
    const sign = profit > 0 ? "+" : "";
    return (
      <span
        className={`font-mono text-xs font-semibold ${profit > 0 ? "text-success-soft-foreground" : "text-destructive"}`}
      >
        {sign}
        {fmt(profit)}
      </span>
    );
  };
  return { fmtAvgPrice, profitCell };
}

function groupComparisonItems(rawItems: SalesItem[], stockGroupFilter: string, codeMap: Map<string, ItemRow>) {
  for (const item of rawItems) {
    if (!item.stockItemCode) continue;
    if (stockGroupFilter !== "all" && item.stockGroupName !== stockGroupFilter) continue;

    const groupKey = item.stockItemCode.trim();

    let row = codeMap.get(groupKey);
    if (!row) {
      row = {
        stockItemCode: groupKey,
        stockItemName: item.stockItemName,
        stockGroupName: item.stockGroupName || "",
        byCompany: {},
      };
      codeMap.set(groupKey, row);
    }
    const compCode = item.companyCode;

    if (!row.byCompany[compCode]) {
      row.byCompany[compCode] = { totalSales: 0, totalQty: 0, costProfit: 0 };
    }

    const entry = row.byCompany[compCode];
    entry.totalSales += parseFloat(item.totalSales || "0");
    entry.totalQty += parseFloat(item.quantity || "0");
    entry.costProfit += parseFloat(item.costProfit || "0");
  }
}
