// Extracted from ./useStockOTWContentState.ts
import { panelsText } from "@/i18n/catalog/panels";
import type { SpContainerWithLines } from "../containers/types";
import { type GroupedStockItem, type StockItem } from "@/lib/stockOtwWirePayload";

export function buildColumnFiltersReady({
  hasLoadedSources,
  hasErrors,
  isLoading,
  fetchingContainers,
  fetchingOtwItems,
  isSupplierPartner,
  fetchingSpContainers,
}: {
  hasLoadedSources: boolean;
  hasErrors: boolean;
  isLoading: boolean;
  fetchingContainers: boolean;
  fetchingOtwItems: boolean;
  isSupplierPartner: boolean;
  fetchingSpContainers: boolean;
}) {
  return (
    hasLoadedSources &&
    !hasErrors &&
    !isLoading &&
    !fetchingContainers &&
    !fetchingOtwItems &&
    !(isSupplierPartner && fetchingSpContainers)
  );
}

export function combineStockOtwLines(otwItemsRaw: StockItem[], spOtwContainers: SpContainerWithLines[]): StockItem[] {
  const nativeLines: StockItem[] = [];
  for (const container of spOtwContainers) {
    const factor = 1 - Number(container.discountPct || 0) / 100;
    for (const line of container.lines ?? []) {
      const qty = Number(line.qty || 0);
      const rate = Number(line.unitRateUsd || 0) * factor;
      nativeLines.push({
        stockItemCode: line.articleCode || "",
        stockItemName: line.description || line.articleCode || panelsText("panels.unnamedItem"),
        quantity: String(qty),
        totalCost: String(qty * rate),
        rate: String(rate),
        containerNumber: container.containerNumber || container.invoiceNumber || "SP #" + container.id,
        supplierName: container.supplierName || "",
        importDate: container.invoiceDate || "",
        gradeId: null,
        gradeName: null,
        categoryId: null,
        categoryName: null,
      });
    }
  }
  return [...otwItemsRaw, ...nativeLines];
}

export function groupStockOtwItems(stockItems: StockItem[]): GroupedStockItem[] {
  const grouped = new Map<string, GroupedStockItem>();
  stockItems.forEach((item) => {
    const name = item.stockItemName;
    const qty = parseFloat(item.quantity || "0");
    const cost = parseFloat(item.totalCost || "0");
    let group = grouped.get(name);
    if (!group) {
      group = {
        stockItemName: name,
        totalQuantity: 0,
        totalCost: 0,
        containerCount: 0,
        gradeName: item.gradeName ?? null,
        categoryName: item.categoryName ?? null,
        containers: [],
      };
      grouped.set(name, group);
    }
    if (!group.gradeName && item.gradeName) group.gradeName = item.gradeName;
    if (!group.categoryName && item.categoryName) group.categoryName = item.categoryName;
    group.totalQuantity += isNaN(qty) ? 0 : qty;
    group.totalCost += isNaN(cost) ? 0 : cost;
    const existingContainer = group.containers.find((c) => c.containerNumber === item.containerNumber);
    const itemRate = parseFloat(item.rate || "0");
    if (existingContainer) {
      existingContainer.quantity += isNaN(qty) ? 0 : qty;
      existingContainer.cost += isNaN(cost) ? 0 : cost;
    } else {
      group.containers.push({
        containerNumber: item.containerNumber,
        quantity: isNaN(qty) ? 0 : qty,
        cost: isNaN(cost) ? 0 : cost,
        rate: isNaN(itemRate) ? 0 : itemRate,
        supplierName: item.supplierName,
      });
    }
  });
  grouped.forEach((group) => {
    group.containerCount = group.containers.length;
  });
  return Array.from(grouped.values()).sort((a, b) => a.stockItemName.localeCompare(b.stockItemName));
}
