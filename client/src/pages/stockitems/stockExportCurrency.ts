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

export function indexStockExportMetadata(
  locationPrices: readonly { stockItemId: number; locationId: number; sellingPrice: string }[],
  aliasData: readonly { stockItemId: number; aliasCode: string }[]
) {
  const priceMap = new Map<number, Record<string, string>>();
  for (const price of locationPrices) {
    let itemPrices = priceMap.get(price.stockItemId);
    if (!itemPrices) {
      itemPrices = {};
      priceMap.set(price.stockItemId, itemPrices);
    }
    itemPrices[String(price.locationId)] = price.sellingPrice;
  }
  const aliasMap = new Map<number, string[]>();
  for (const alias of aliasData) {
    let aliases = aliasMap.get(alias.stockItemId);
    if (!aliases) {
      aliases = [];
      aliasMap.set(alias.stockItemId, aliases);
    }
    aliases.push(alias.aliasCode);
  }
  return { priceMap, aliasMap };
}

export function stockCostFields(cost: CostDubaiRow | undefined, allow: boolean, knownCurrencies: boolean) {
  return {
    costDubai: allow ? (cost?.costDubai ?? null) : null,
    ...(allow && knownCurrencies ? { costDubaiCurrency: cost?.costDubaiCurrency ?? null } : {}),
  };
}
