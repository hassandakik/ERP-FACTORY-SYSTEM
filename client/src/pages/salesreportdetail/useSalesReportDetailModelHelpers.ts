// Extracted from ./useSalesReportDetailModel.ts
import type { ItemGroup, SalesReportItem, VoucherGroup } from "./types";

/** Group items by stock item name, with a per-location breakdown sorted by location name. */
export function groupItemsByStockItem(filteredItems: SalesReportItem[], allCompanies: boolean): ItemGroup[] {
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
  return itemGroups;
}

/** By-Sale view: one group per voucher, newest first. */
export function groupItemsByVoucher(baseFilteredItems: SalesReportItem[]): VoucherGroup[] {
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
  return allVoucherGroups;
}
