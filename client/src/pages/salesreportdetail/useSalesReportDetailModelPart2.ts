// Extracted from ./useSalesReportDetailModel.ts
import { searchAny } from "@shared/searchNormalization";
import { useQuery } from "@tanstack/react-query";
import { useEscapeToParent } from "@/hooks/use-escape-to-parent";
import type { ItemGroup, SalesReportItem } from "./types";
import type { useSalesReportDetailModelPart1 } from "./useSalesReportDetailModelPart1";

export function useSalesReportDetailModelPart2({
  plFilter,
  plBasis,
}: Pick<ReturnType<typeof useSalesReportDetailModelPart1>, "plFilter" | "plBasis">) {
  useEscapeToParent("/sales-report");

  const params = new URLSearchParams(window.location.search);
  const startDate = params.get("startDate") || "";
  const endDate = params.get("endDate") || "";
  const displayDate = params.get("displayDate") || startDate;
  const locationId = params.get("locationId") || "";
  const stockItemId = params.get("stockItemId") || "";
  const stockGroupId = params.get("stockGroupId") || "";
  const searchTerm = params.get("searchTerm") || "";
  const grouping = params.get("grouping") || "daily";
  const allCompanies = params.get("allCompanies") === "true";
  const companyFilter = params.get("companyFilter") || "";
  const isCreditSaleParam = params.get("isCreditSale");

  const queryParams = new URLSearchParams();
  if (startDate) queryParams.append("startDate", startDate);
  if (endDate) queryParams.append("endDate", endDate);
  if (locationId && locationId !== "all") queryParams.append("locationId", locationId);
  if (stockItemId && stockItemId !== "all") queryParams.append("stockItemId", stockItemId);
  if (stockGroupId && stockGroupId !== "all") queryParams.append("stockGroupId", stockGroupId);
  if (allCompanies && companyFilter) queryParams.append("companyFilter", companyFilter);
  const queryString = queryParams.toString();

  const apiBase = allCompanies ? "/api/dashboard/sales-report-all" : "/api/sales-report";
  const apiUrl = queryString ? `${apiBase}?${queryString}` : apiBase;

  const { data: items = [], isLoading } = useQuery<SalesReportItem[]>({
    queryKey: [apiUrl],
    enabled: !!startDate,
  });

  // Apply P/L filter, credit sale filter, and optional search term filter
  const filteredItems = items.filter((item) => {
    // Separate credit vs cash items based on which row was clicked
    if (isCreditSaleParam === "true" && !item.isCreditSale) return false;
    if (isCreditSaleParam === "false" && item.isCreditSale) return false;
    if (searchTerm) {
      const matches = searchAny(searchTerm, item.stockItemName, item.locationName);
      if (!matches) return false;
    }
    if (plFilter === "all") return true;
    const value = plBasis === "cost" ? parseFloat(item.costProfit) : item.configuredProfit;
    if (plFilter === "gain") return value > 0;
    if (plFilter === "loss") return value < 0;
    return true;
  });

  // Group items by stock item name
  const itemGroupMap = new Map<number, ItemGroup>();
  filteredItems.forEach((item) => {
    if (!itemGroupMap.has(item.stockItemId)) {
      itemGroupMap.set(item.stockItemId, {
        stockItemId: item.stockItemId,
        stockItemName: item.stockItemName,
        stockItemCode: item.stockItemCode,
        totalQty: 0,
        totalSales: 0,
        totalCost: 0,
        totalConfiguredCost: 0,
        costProfit: 0,
        configuredProfit: 0,
        locationBreakdown: [],
      });
    }
    const g = itemGroupMap.get(item.stockItemId)!;
    const qty = parseFloat(item.quantity);
    g.totalQty += qty;
    g.totalSales += parseFloat(item.totalSales || "0");
    g.totalCost += parseFloat(item.totalCost || "0");
    g.totalConfiguredCost += item.totalConfiguredCost || 0;
    g.costProfit += parseFloat(item.costProfit || "0");
    g.configuredProfit += item.configuredProfit || 0;

    // Also track per-location breakdown within this item group
    // In all-companies mode, use composite key so same-named locations across companies are separate
    const locKey = allCompanies
      ? `${item.companyId ?? "?"}-${item.locationId ?? "no-location"}`
      : String(item.locationId ?? "no-location");
    const locDisplayName = item.locationName || "No Location";
    let locSummary = g.locationBreakdown.find((l) => l.locationKey === locKey);
    if (!locSummary) {
      locSummary = {
        locationKey: locKey,
        locationId: item.locationId,
        locationName: locDisplayName,
        totalQty: 0,
        totalSales: 0,
        totalCost: 0,
        totalConfiguredCost: 0,
        costProfit: 0,
        configuredProfit: 0,
        items: [],
      };
      g.locationBreakdown.push(locSummary);
    }
    locSummary.totalQty += qty;
    locSummary.totalSales += parseFloat(item.totalSales || "0");
    locSummary.totalCost += parseFloat(item.totalCost || "0");
    locSummary.totalConfiguredCost += item.totalConfiguredCost || 0;
    locSummary.costProfit += parseFloat(item.costProfit || "0");
    locSummary.configuredProfit += item.configuredProfit || 0;
    locSummary.items.push(item);
  });

  const itemGroups = Array.from(itemGroupMap.values()).sort((a, b) => a.stockItemName.localeCompare(b.stockItemName));

  // Sort location breakdowns alphabetically
  itemGroups.forEach((g) => {
    g.locationBreakdown.sort((a, b) => a.locationName.localeCompare(b.locationName));
  });
  return {
    displayDate,
    searchTerm,
    grouping,
    allCompanies,
    isCreditSaleParam,
    items,
    isLoading,
    filteredItems,
    itemGroups,
  };
}
