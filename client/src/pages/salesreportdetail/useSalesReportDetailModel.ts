import { searchAny } from "@shared/searchNormalization";
import { type SetStateAction, type Dispatch, useMemo, useState } from "react";
import { useCompany } from "@/contexts/CompanyContext";
import { useToolbarColumnRules } from "@/pages/stock-ledger/useToolbarColumnRules";
import { salesReportDetailColumns } from "./salesReportDetailColumns";
import { useQuery } from "@tanstack/react-query";
import { useBackToParent } from "@/hooks/use-back-to-parent";
import { useEscapeToParent } from "@/hooks/use-escape-to-parent";
import { useCurrencyContext } from "@/contexts/CurrencyContext";
import type { PLBasis, PLFilter, SalesReportItem } from "./types";
import { LOCATION_PALETTE } from "./utils";
import { projectSalesReportItemToZmw } from "./projectSalesReportItemToZmw";
import { groupItemsByStockItem, groupItemsByVoucher } from "./useSalesReportDetailModelHelpers";
import { loadSalesReport } from "./loadSalesReport";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { salesReportCatalog } from "@/i18n/catalog/sales-report";

/**
 * A failed refresh withholds the report (an authorization refusal, a company
 * change or an invalid answer), except a server outage (5xx): the rows already
 * loaded for this same company and role stay on screen with a warning.
 */
function visibleReportItems(items: SalesReportItem[], isError: boolean, error: unknown): SalesReportItem[] {
  if (!isError) return items;
  return ((error as { status?: number } | null)?.status ?? 0) >= 500 ? items : [];
}

export function useSalesReportDetailModel() {
  const { t } = useModuleTranslation(salesReportCatalog);
  const handleBack = useBackToParent();
  const { selectedCompany } = useCompany();
  const { formatAmount: formatBaseAmount, formatAmountRaw, selectedCurrency, exchangeRate } = useCurrencyContext();
  const [plFilter, setPlFilter] = useState<PLFilter>("all");
  const [plBasis, setPlBasis] = useState<PLBasis>("config");
  const [expandedItems, setExpandedItems] = useState<Set<string>>(new Set());
  const [expandedLocations, setExpandedLocations] = useState<Set<string>>(new Set());
  const [viewMode, setViewMode] = useState<"items" | "bySale">("items");
  const [expandedVouchers, setExpandedVouchers] = useState<Set<number>>(new Set());

  const ITEM_COLUMNS = [
    { id: "qty" as const, label: t("sales-report.qty") },
    { id: "costPrice" as const, label: t("sales-report.costPrice") },
    { id: "pricePerBale" as const, label: t("sales-report.priceBale") },
    { id: "costProfitBale" as const, label: t("sales-report.costProfitBale") },
    { id: "hassanPrice" as const, label: t("sales-report.hassanSPrice") },
    { id: "hassanProfitBale" as const, label: t("sales-report.hassanSProfitBale") },
    { id: "hassanProfitTotal" as const, label: t("sales-report.hassanSProfit") },
    { id: "costProfitTotal" as const, label: t("sales-report.costProfit") },
  ];
  type ItemColumnId = (typeof ITEM_COLUMNS)[number]["id"];
  // Keep the Cost Profit total available in the selector, but off by default.
  const [hiddenColumns, setHiddenColumns] = useState<Set<ItemColumnId>>(new Set(["costProfitTotal"]));
  const col = (id: ItemColumnId) => !hiddenColumns.has(id);
  const toggleColumn = (id: ItemColumnId) => {
    setHiddenColumns((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  useEscapeToParent("/sales-report");
  const params = new URLSearchParams(window.location.search);
  const resolveStartDate = () => params.get("startDate") || "";
  const startDate = resolveStartDate();
  const endDate = params.get("endDate") || "";
  const displayDate = params.get("displayDate") || startDate;
  const locationId = params.get("locationId") || "";
  const stockItemId = params.get("stockItemId") || "";
  const stockGroupId = params.get("stockGroupId") || "";
  const stockGroupName = params.get("stockGroupName") || "";
  const searchTerm = params.get("searchTerm") || "";
  const grouping = params.get("grouping") || "daily";
  const allCompanies = params.get("allCompanies") === "true";
  const companyFilter = params.get("companyFilter") || "";
  const isCreditSaleParam = params.get("isCreditSale");

  const queryParams = buildReportParams(startDate, endDate, locationId, stockItemId);
  const apiUrl = buildDetailUrl(stockGroupId, queryParams, allCompanies, stockGroupName, companyFilter);

  const {
    data: reportItems = [],
    error,
    isError,
    isFetching,
    isPending,
    refetch,
  } = useQuery<SalesReportItem[]>({
    queryKey: [apiUrl, { companyId: selectedCompany?.id, role: selectedCompany?.role }],
    queryFn: ({ signal }) => loadSalesReport(apiUrl, signal),
    enabled: !!startDate,
    staleTime: 0,
    refetchOnMount: "always",
  });

  const baseItems = visibleReportItems(reportItems, isError, error);
  const rate = Number(exchangeRate);
  const validRate = Number.isFinite(rate) && rate > 0;
  const allLocked =
    baseItems.length > 0 &&
    baseItems.every(
      (item) =>
        item.voucherCurrency === "ZMW" &&
        Number.isFinite(Number(item.voucherExchangeRate)) &&
        Number(item.voucherExchangeRate) > 0
    );
  const canConvertZmw = () => selectedCurrency === "ZMW" && (validRate || allLocked);
  const showZmw = canConvertZmw();
  const formatAmount = showZmw ? formatAmountRaw : formatBaseAmount;
  const items = showZmw ? baseItems.map((item) => projectSalesReportItemToZmw(item, rate)) : baseItems;
  const hasUnverifiedZmw =
    showZmw && baseItems.some((item) => item.voucherCurrency === "ZMW" && item.nativeZmwVerified !== true);
  // Credit and search scope come from the report row that opened this page.
  const scopedItems = items.filter((item) => {
    if (isCreditSaleParam === "true" && !item.isCreditSale) return false;
    if (isCreditSaleParam === "false" && item.isCreditSale) return false;
    return !searchTerm || searchAny(searchTerm, item.stockItemName, item.locationName);
  });
  const lineColumns = useMemo(() => salesReportDetailColumns(allCompanies), [allCompanies]);
  const resolveSalesReportDetailSelected = () =>
    `sales-report-detail:${selectedCompany?.id ?? "none"}:${apiUrl}:${isCreditSaleParam ?? ""}:${searchTerm}`;
  const resolvePendingScopedItems = () => (isPending ? [] : scopedItems);
  const lineRules = useToolbarColumnRules(
    resolvePendingScopedItems(),
    lineColumns,
    resolveSalesReportDetailSelected(),
    "sales-report-lines",
    t("sales-report.saleLineColumnFilters")
  );
  const ruledItems = isPending ? scopedItems : lineRules.filteredRows;
  // Apply the P/L filter to the column-filtered lines
  const filteredItems = ruledItems.filter((item) => {
    if (plFilter === "all") return true;
    const value = plBasis === "cost" ? parseFloat(item.costProfit) : item.configuredProfit;
    if (plFilter === "gain") return value > 0;
    if (plFilter === "loss") return value < 0;
    return true;
  });

  // Group items by stock item name
  const itemGroups = groupItemsByStockItem(filteredItems, allCompanies);

  // Build a stable color map for all unique locations (all companies view or multiple locations)
  const allLocKeys = Array.from(
    new Set(
      filteredItems.map((i) =>
        allCompanies ? `${i.companyId ?? "?"}-${i.locationId ?? "no-location"}` : String(i.locationId ?? "no-location")
      )
    )
  );
  const locationColorMap = new Map<string, (typeof LOCATION_PALETTE)[0]>();
  allLocKeys.forEach((key, idx) => {
    locationColorMap.set(key, LOCATION_PALETTE[idx % LOCATION_PALETTE.length]);
  });
  // Apply colors when multiple distinct locations exist (all-companies view or item sold in many locations)
  const multipleLocations = allLocKeys.length > 1;

  const toggleItem = (key: string) => {
    toggleExpandedItem(setExpandedItems, key);
  };

  const toggleLocation = (key: string) => {
    setExpandedLocations((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  };

  // Compute unique customer name(s) for credit sale badge
  const creditCustomerNames = buildCreditCustomerNames(isCreditSaleParam, filteredItems);
  const creditCustomerLabel = buildCreditCustomerLabel(creditCustomerNames);

  const totalQty = filteredItems.reduce((sum, item) => sum + parseFloat(item.quantity), 0);
  const totalSales = filteredItems.reduce((sum, item) => sum + parseFloat(item.totalSales || "0"), 0);
  const totalCost = filteredItems.reduce((sum, item) => sum + parseFloat(item.totalCost || "0"), 0);
  const totalConfiguredCost = filteredItems.reduce((sum, item) => sum + (item.totalConfiguredCost || 0), 0);
  const costProfit = totalSales - totalCost;
  const configuredProfit = totalSales - totalConfiguredCost;

  // By-Sale view: group items by voucher, applying plFilter at the voucher level
  const allVoucherGroups = groupItemsByVoucher(ruledItems);

  const voucherGroups = allVoucherGroups.filter((vg) => {
    if (plFilter === "all") return true;
    const value = plBasis === "cost" ? vg.costProfit : vg.configuredProfit;
    if (plFilter === "gain") return value > 0;
    if (plFilter === "loss") return value < 0;
    return true;
  });

  const toggleVoucher = (id: number) => {
    setExpandedVouchers((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const profitFilters = { plFilter, setPlFilter, plBasis, setPlBasis };
  return {
    handleBack,
    formatAmount,
    hasUnverifiedZmw,
    ...profitFilters,
    expandedItems,
    setExpandedItems,
    expandedLocations,
    setExpandedLocations,
    viewMode,
    setViewMode,
    expandedVouchers,
    setExpandedVouchers,
    ITEM_COLUMNS,
    hiddenColumns,
    setHiddenColumns,
    col,
    toggleColumn,
    displayDate,
    hasSelectedPeriod: Boolean(startDate),
    grouping,
    allCompanies,
    selectedCompanyId: selectedCompany?.id,
    isCreditSaleParam,
    searchTerm,
    items,
    error,
    isError,
    isFetching,
    isPending,
    refetch,
    filteredItems,
    itemGroups,
    locationColorMap,
    multipleLocations,
    toggleItem,
    toggleLocation,
    creditCustomerLabel,
    totalQty,
    totalSales,
    totalCost,
    totalConfiguredCost,
    costProfit,
    configuredProfit,
    voucherGroups,
    lineRules,
    toggleVoucher,
  };
}

function toggleExpandedItem(setExpandedItems: Dispatch<SetStateAction<Set<string>>>, key: string) {
  setExpandedItems((prev) => {
    const next = new Set(prev);
    if (next.has(key)) next.delete(key);
    else next.add(key);
    return next;
  });
}

function buildCreditCustomerNames(isCreditSaleParam: string | null, filteredItems: SalesReportItem[]) {
  return isCreditSaleParam === "true"
    ? [
        ...new Set(
          filteredItems
            .map((item) => item.customerName)
            .filter((n): n is string => !!n)
            .map((n) => n.replace(/ - Customer Account$/i, "").trim())
        ),
      ]
    : [];
}

function buildCreditCustomerLabel(creditCustomerNames: string[]) {
  return creditCustomerNames.length === 1
    ? creditCustomerNames[0]
    : creditCustomerNames.length > 1
      ? `${creditCustomerNames.length} customers`
      : null;
}

function buildDetailUrl(
  stockGroupId: string,
  queryParams: URLSearchParams,
  allCompanies: boolean,
  stockGroupName: string,
  companyFilter: string
) {
  if (stockGroupId && stockGroupId !== "all") queryParams.append("stockGroupId", stockGroupId);
  if (allCompanies && stockGroupName) queryParams.append("stockGroupName", stockGroupName);
  if (allCompanies && companyFilter) queryParams.append("companyFilter", companyFilter);
  const queryString = queryParams.toString();

  const apiBase = allCompanies ? "/api/dashboard/sales-report-all" : "/api/sales-report";
  const apiUrl = queryString ? `${apiBase}?${queryString}` : apiBase;
  return apiUrl;
}

function buildReportParams(startDate: string, endDate: string, locationId: string, stockItemId: string) {
  const queryParams = new URLSearchParams();
  if (startDate) queryParams.append("startDate", startDate);
  if (endDate) queryParams.append("endDate", endDate);
  if (locationId && locationId !== "all") queryParams.append("locationId", locationId);
  if (stockItemId && stockItemId !== "all") queryParams.append("stockItemId", stockItemId);
  return queryParams;
}
