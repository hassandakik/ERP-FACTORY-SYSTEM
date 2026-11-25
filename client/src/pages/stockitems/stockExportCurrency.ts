import type { UniversalExcelColumn } from "@shared/universal-excel/engine";
import type { StockItem } from "./types";

interface CostDubaiRow {
  stockItemId: number;
  costDubai: string;
  costDubaiCurrency?: string | null;
}

export function resolveStockCostCurrencies(items: readonly StockItem[], costs: readonly CostDubaiRow[]) {
  const costDubaiMap = new Map(costs.map((cost) => [cost.stockItemId, cost]));
  const knownCostCurrencies = items.every((item) => {
    const cost = costDubaiMap.get(item.id);
    return cost?.costDubai == null || /^[A-Z][A-Z0-9]{1,9}$/.test(cost.costDubaiCurrency?.trim().toUpperCase() ?? "");
  });
  return { costDubaiMap, knownCostCurrencies };
}

export function formatStockPriceColumns(
  columns: UniversalExcelColumn[],
  allowStockRates: boolean,
  knownCostCurrencies: boolean
): UniversalExcelColumn[] {
  return columns.map((column) => {
    if (column.key === "costDubai" && allowStockRates && knownCostCurrencies) {
      return { ...column, numberFormat: "unit-price" as const, currencyKey: "costDubaiCurrency" };
    }
    if (column.key === "defaultSellingPrice" || column.key.startsWith("location_price__")) {
      return {
        ...column,
        numberFormat: "unit-price" as const,
        numberFormatOptions: { currencyCode: "USD" },
      };
    }
    return column;
  });
}
