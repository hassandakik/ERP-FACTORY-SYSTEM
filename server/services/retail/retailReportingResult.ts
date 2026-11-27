// Extracted from ./retailReporting.ts
import type { QueryResult } from "pg";

import type { RetailReportFilters } from "./retailReportingTypes";

const numberValue = (value: unknown): number => {
  const parsed = Number(value ?? 0);
  return Number.isFinite(parsed) ? parsed : 0;
};

const mapNumericFields = <T extends Record<string, unknown>>(row: T, fields: string[]): T => {
  const next = { ...row };
  for (const field of fields) {
    (next as Record<string, unknown>)[field] = numberValue(row[field]);
  }
  return next;
};

/** The bound parameters of the dashboard queries, with and without a location. */
export function retailDashboardParams(filters: RetailReportFilters, slowMovingDays: number) {
  const inventoryParams: unknown[] = filters.locationId ? [filters.companyId, filters.locationId] : [filters.companyId];
  const financialParams: unknown[] = filters.locationId
    ? [filters.companyId, filters.from, filters.to, filters.locationId]
    : [filters.companyId, filters.from, filters.to];
  const slowMovingParams: unknown[] = filters.locationId
    ? [filters.companyId, filters.locationId, slowMovingDays]
    : [filters.companyId, slowMovingDays];
  return { inventoryParams, financialParams, slowMovingParams };
}

/** The dashboard built from the six query results, numeric columns as numbers. */
export function retailDashboardResult(filters: RetailReportFilters, results: QueryResult[]) {
  const [
    inventorySummaryResult,
    financialSummaryResult,
    rankingsResult,
    lowStockResult,
    outOfStockResult,
    slowMovingResult,
  ] = results;

  const inventorySummary = mapNumericFields(inventorySummaryResult.rows[0] ?? {}, [
    "inventory_quantity",
    "inventory_value",
    "product_count",
    "variant_count",
    "low_stock_count",
    "out_of_stock_count",
  ]);
  const financialSummary = mapNumericFields(financialSummaryResult.rows[0] ?? {}, [
    "revenue",
    "tax_collected",
    "discount_given",
    "customer_count",
    "cogs",
    "gross_profit",
    "units_sold",
    "sale_lines",
  ]);
  const rankings = (rankingsResult.rows[0]?.rankings ?? {
    products: [],
    brands: [],
    sizes: [],
    locations: [],
  }) as Record<string, Array<Record<string, unknown>>>;

  for (const group of ["products", "brands", "sizes", "locations"]) {
    rankings[group] = (rankings[group] ?? []).map((row) =>
      mapNumericFields(row, ["product_id", "location_id", "quantity", "revenue", "cogs", "profit"])
    );
  }

  return {
    period: {
      from: filters.from.toISOString(),
      to: filters.to.toISOString(),
      locationId: filters.locationId ?? null,
    },
    summary: { ...inventorySummary, ...financialSummary },
    bestSellingProducts: rankings.products,
    bestSellingBrands: rankings.brands,
    bestSellingSizes: rankings.sizes,
    salesByLocation: rankings.locations,
    lowStock: lowStockResult.rows.map((row) =>
      mapNumericFields(row, ["product_id", "variant_id", "location_id", "quantity", "threshold"])
    ),
    outOfStock: outOfStockResult.rows.map((row) => mapNumericFields(row, ["product_id", "variant_id", "quantity"])),
    slowMoving: slowMovingResult.rows.map((row) => mapNumericFields(row, ["product_id", "variant_id", "quantity"])),
    profitByProduct: rankings.products,
    profitByBrand: rankings.brands,
  };
}
