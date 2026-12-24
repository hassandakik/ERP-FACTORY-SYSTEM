import { utcToday } from "../../lib/dateUtils";
import Decimal from "decimal.js";

import { calculateHistoricalInventoryByLocation } from "../../routes/helpers/inventoryHistoryHelpers";
import type { StockInSalesReportFilters, StockInSalesReportResult } from "./stockInSalesReportService";

export interface StockInSalesReconciliation {
  asOfDate: string;
  expectedClosingQty: number;
  expectedClosingValue: number;
  actualStockQty: number;
  actualStockValue: number;
  differenceQty: number;
  differenceValue: number;
  matches: boolean;
}

const ZERO = new Decimal(0);

function decimal(value: unknown): Decimal {
  if (value === null || value === undefined || value === "") return ZERO;
  try {
    return new Decimal(String(value));
  } catch {
    return ZERO;
  }
}

function toNumber(value: Decimal, places: number): number {
  return Number(value.toDecimalPlaces(places, Decimal.ROUND_HALF_UP).toString());
}

function matchesFilters(
  row: {
    stockGroupId?: unknown;
    stockItemCode?: unknown;
    stockItemName?: unknown;
    stockGroupName?: unknown;
    stockGroupCode?: unknown;
  },
  filters: StockInSalesReportFilters
): boolean {
  // Zod builds this as a number[]; checked again here so a repeated or raw
  // query value can never reach the array methods.
  const groupIds: unknown = filters.stockGroupIds;
  if (Array.isArray(groupIds) && groupIds.length > 0 && !groupIds.includes(Number(row.stockGroupId))) return false;
  // See stockInSalesReportService: never trust the type of a query value.
  if (typeof filters.search !== "string" || !filters.search) return true;
  const needle = filters.search.toLocaleLowerCase();
  return [row.stockItemCode, row.stockItemName, row.stockGroupName, row.stockGroupCode]
    .filter((value) => value !== null && value !== undefined)
    .some((value) => String(value).toLocaleLowerCase().includes(needle));
}

function todayIso(): string {
  return utcToday();
}

export async function getStockInSalesReconciliation(
  filters: StockInSalesReportFilters,
  result: StockInSalesReportResult
): Promise<StockInSalesReconciliation> {
  const today = todayIso();
  const requestedAsOf = filters.endDate && filters.endDate < today ? filters.endDate : today;
  const balances = await calculateHistoricalInventoryByLocation(filters.locationIds, filters.companyId, requestedAsOf);

  let actualQty = ZERO;
  let actualValue = ZERO;
  for (const locationId of filters.locationIds) {
    for (const row of balances.get(locationId) ?? []) {
      if (!matchesFilters(row, filters)) continue;
      actualQty = actualQty.plus(decimal(row.quantity));
      actualValue = actualValue.plus(decimal(row.totalValue));
    }
  }

  const expectedQty = decimal(result.summary.closingStockQty);
  const expectedValue = decimal(result.summary.closingStockValue);
  const differenceQty = actualQty.minus(expectedQty);
  const differenceValue = actualValue.minus(expectedValue);

  return {
    asOfDate: requestedAsOf,
    expectedClosingQty: toNumber(expectedQty, 3),
    expectedClosingValue: toNumber(expectedValue, 2),
    actualStockQty: toNumber(actualQty, 3),
    actualStockValue: toNumber(actualValue, 2),
    differenceQty: toNumber(differenceQty, 3),
    differenceValue: toNumber(differenceValue, 2),
    matches: differenceQty.abs().lte(0.0005),
  };
}

export function attachStockInSalesReconciliation<T extends StockInSalesReportResult>(
  result: T,
  reconciliation: StockInSalesReconciliation
): T & { reconciliation: StockInSalesReconciliation } {
  return { ...result, reconciliation };
}
