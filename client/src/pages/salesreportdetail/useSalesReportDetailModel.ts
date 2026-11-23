import { searchAny } from "@shared/searchNormalization";
import { useState } from "react";
import type { VoucherGroup } from "./types";
import { LOCATION_PALETTE } from "./utils";
import { useSalesReportDetailModelPart1 } from "./useSalesReportDetailModelPart1";
import { useSalesReportDetailModelPart2 } from "./useSalesReportDetailModelPart2";

export function useSalesReportDetailModel() {
  const step1Result = useSalesReportDetailModelPart1();
  const {
    handleBack,
    formatAmount,
    plFilter,
    setPlFilter,
    plBasis,
    setPlBasis,
    expandedItems,
    setExpandedItems,
    expandedLocations,
    setExpandedLocations,
    viewMode,
    setViewMode,
    expandedVouchers,
    setExpandedVouchers,
    ITEM_COLUMNS,
  } = step1Result;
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

  const step2Result = useSalesReportDetailModelPart2({ plFilter, plBasis });
  const {
    displayDate,
    searchTerm,
    grouping,
    allCompanies,
    isCreditSaleParam,
    items,
    isLoading,
    filteredItems,
    itemGroups,
  } = step2Result;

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
    setExpandedItems((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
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
  const creditCustomerNames =
    isCreditSaleParam === "true"
      ? [
          ...new Set(
            filteredItems
              .map((item) => item.customerName)
              .filter((n): n is string => !!n)
              .map((n) => n.replace(/ - Customer Account$/i, "").trim())
          ),
        ]
      : [];
  const creditCustomerLabel =
    creditCustomerNames.length === 1
      ? creditCustomerNames[0]
      : creditCustomerNames.length > 1
        ? `${creditCustomerNames.length} customers`
        : null;

  const totalQty = filteredItems.reduce((sum, item) => sum + parseFloat(item.quantity), 0);
  const totalSales = filteredItems.reduce((sum, item) => sum + parseFloat(item.totalSales || "0"), 0);
  const totalCost = filteredItems.reduce((sum, item) => sum + parseFloat(item.totalCost || "0"), 0);
  const totalConfiguredCost = filteredItems.reduce((sum, item) => sum + (item.totalConfiguredCost || 0), 0);
  const costProfit = totalSales - totalCost;
  const configuredProfit = totalSales - totalConfiguredCost;

  // By-Sale view: group items by voucher, applying plFilter at the voucher level
  const baseFilteredItems = items.filter((item) => {
    if (isCreditSaleParam === "true" && !item.isCreditSale) return false;
    if (isCreditSaleParam === "false" && item.isCreditSale) return false;
    if (searchTerm) {
      const matches = searchAny(searchTerm, item.stockItemName, item.locationName);
      if (!matches) return false;
    }
    return true;
  });

  const voucherGroupMap = new Map<number, VoucherGroup>();
  baseFilteredItems.forEach((item) => {
    if (!voucherGroupMap.has(item.voucherId)) {
      voucherGroupMap.set(item.voucherId, {
        voucherId: item.voucherId,
        voucherNumber: item.voucherNumber,
        voucherDate: item.voucherDate,
        createdAt: item.createdAt,
        locationName: item.locationName || "No Location",
        totalQty: 0,
        totalSales: 0,
        totalCost: 0,
        totalConfiguredCost: 0,
        costProfit: 0,
        configuredProfit: 0,
        items: [],
      });
    }
    const g = voucherGroupMap.get(item.voucherId)!;
    g.totalQty += parseFloat(item.quantity);
    g.totalSales += parseFloat(item.totalSales || "0");
    g.totalCost += parseFloat(item.totalCost || "0");
    g.totalConfiguredCost += item.totalConfiguredCost || 0;
    g.costProfit += parseFloat(item.costProfit || "0");
    g.configuredProfit += item.configuredProfit || 0;
    g.items.push(item);
    // Use the most common location name (set from first item, good enough)
    if (g.items.length === 1) g.locationName = item.locationName || "No Location";
  });

  const allVoucherGroups = Array.from(voucherGroupMap.values()).sort(
    (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
  );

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

  return {
    handleBack,
    formatAmount,
    plFilter,
    setPlFilter,
    plBasis,
    setPlBasis,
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
    grouping,
    allCompanies,
    isCreditSaleParam,
    searchTerm,
    items,
    isLoading,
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
    toggleVoucher,
  };
}
