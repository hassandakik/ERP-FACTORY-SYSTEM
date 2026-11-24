import { searchAny } from "@shared/searchNormalization";
import { punctuationInsensitiveSearch } from "../../lib/searchNormalization";
import { and, eq, gte, inArray, isNull, lte, sql, type SQL } from "drizzle-orm";
import { reportFilters, summarizeStockInSalesRows, toMetrics } from "./stockInSalesReportServiceMetrics";
import { db } from "../../db";
import { calculateHistoricalLocationInventory } from "../../routes/helpers/inventoryHistoryHelpers";
import {
  creditNoteItems,
  locations,
  salesItems,
  stockGroups,
  stockItems,
  stockTransferItems,
  stockTransferVouchers,
  vouchers,
} from "@shared/schema";
import {
  ZERO,
  addCommonItemFilters,
  addTransferItemFilters,
  buildPeriodKeyExpression,
  decimal,
  emptyMetrics,
  enumeratePeriodKeys,
  getAdjustmentRows,
  getPeriodBounds,
  getStockInRows,
  getTransferInRows,
  keyForDate,
  previousDay,
  type AggregateRow,
  type HistoricalInventoryRow,
  type InventoryBalance,
  type MutableMetrics,
  type StockInSalesReportFilters,
  type StockInSalesReportResult,
  type StockInSalesReportRow,
} from "./stockInSalesReportServiceGetAdjustmentRows";
export type {
  StockInSalesGrouping,
  StockInSalesProfitFilter,
  StockInSalesReportFilters,
  StockInSalesReportMetrics,
  StockInSalesReportResult,
  StockInSalesReportRow,
} from "./stockInSalesReportServiceGetAdjustmentRows";

async function getSalesRows(filters: StockInSalesReportFilters): Promise<AggregateRow[]> {
  const periodKey = buildPeriodKeyExpression(sql<string>`${vouchers.voucherDate}`, filters.grouping);
  const conditions: SQL[] = [
    eq(vouchers.companyId, filters.companyId),
    eq(vouchers.voucherType, "Sales"),
    eq(vouchers.optional, false),
    isNull(vouchers.deletedAt),
    eq(stockItems.companyId, filters.companyId),
  ];
  if (filters.startDate) conditions.push(gte(vouchers.voucherDate, filters.startDate));
  if (filters.endDate) conditions.push(lte(vouchers.voucherDate, filters.endDate));
  addCommonItemFilters(
    conditions,
    filters,
    filters.locationIds.length > 0 ? inArray(vouchers.locationId, filters.locationIds) : undefined,
    filters.search
      ? [
          punctuationInsensitiveSearch(vouchers.voucherNumber, filters.search),
          punctuationInsensitiveSearch(vouchers.locationName, filters.search),
        ]
      : []
  );
  return db
    .select({
      periodKey,
      stockOutQty: sql<string>`COALESCE(SUM(${salesItems.quantity}), 0)`,
      stockOutValue: sql<string>`COALESCE(SUM(${salesItems.totalCost}), 0)`,
      totalSales: sql<string>`COALESCE(SUM(${salesItems.totalSales}), 0)`,
      costOfSales: sql<string>`COALESCE(SUM(${salesItems.totalCost}), 0)`,
      costProfit: sql<string>`COALESCE(SUM(${salesItems.totalSales}::numeric - ${salesItems.totalCost}::numeric), 0)`,
    })
    .from(salesItems)
    .innerJoin(vouchers, eq(salesItems.voucherId, vouchers.id))
    .innerJoin(stockItems, eq(salesItems.stockItemId, stockItems.id))
    .leftJoin(locations, and(eq(vouchers.locationId, locations.id), eq(locations.companyId, filters.companyId)))
    .leftJoin(stockGroups, eq(stockItems.stockGroupId, stockGroups.id))
    .where(and(...conditions))
    .groupBy(periodKey)
    .execute();
}

async function getTransferOutRows(filters: StockInSalesReportFilters): Promise<AggregateRow[]> {
  const periodKey = buildPeriodKeyExpression(sql<string>`${vouchers.voucherDate}`, filters.grouping);
  const conditions: SQL[] = [
    eq(vouchers.companyId, filters.companyId),
    eq(vouchers.optional, false),
    isNull(vouchers.deletedAt),
    eq(stockItems.companyId, filters.companyId),
  ];
  if (filters.startDate) conditions.push(gte(vouchers.voucherDate, filters.startDate));
  if (filters.endDate) conditions.push(lte(vouchers.voucherDate, filters.endDate));
  if (filters.locationIds.length > 0)
    conditions.push(inArray(stockTransferItems.sourceLocationId, filters.locationIds));
  addTransferItemFilters(
    conditions,
    filters,
    filters.search ? [punctuationInsensitiveSearch(vouchers.voucherNumber, filters.search)] : []
  );
  return db
    .select({
      periodKey,
      stockOutQty: sql<string>`COALESCE(SUM(${stockTransferItems.quantity}), 0)`,
      stockOutValue: sql<string>`COALESCE(SUM(${stockTransferItems.totalAmount}), 0)`,
    })
    .from(stockTransferItems)
    .innerJoin(stockTransferVouchers, eq(stockTransferItems.transferId, stockTransferVouchers.id))
    .innerJoin(vouchers, eq(stockTransferVouchers.voucherId, vouchers.id))
    .innerJoin(stockItems, eq(stockTransferItems.stockItemId, stockItems.id))
    .leftJoin(stockGroups, eq(stockItems.stockGroupId, stockGroups.id))
    .where(and(...conditions))
    .groupBy(periodKey)
    .execute();
}

async function getCreditAndDebitNoteRows(filters: StockInSalesReportFilters): Promise<AggregateRow[]> {
  const periodKey = buildPeriodKeyExpression(sql<string>`${vouchers.voucherDate}`, filters.grouping);
  const sign = sql<number>`CASE WHEN ${vouchers.voucherType} = 'Credit Note' THEN -1 ELSE 1 END`;
  const inventoryValue = sql<number>`(${creditNoteItems.quantity} * ${creditNoteItems.inventoryCost})`;
  const noteProfit = sql<number>`(${creditNoteItems.totalValue} - ${inventoryValue})`;
  const conditions: SQL[] = [
    eq(vouchers.companyId, filters.companyId),
    inArray(vouchers.voucherType, ["Credit Note", "Debit Note"]),
    eq(vouchers.optional, false),
    isNull(vouchers.deletedAt),
    eq(stockItems.companyId, filters.companyId),
    eq(locations.companyId, filters.companyId),
  ];
  if (filters.startDate) conditions.push(gte(vouchers.voucherDate, filters.startDate));
  if (filters.endDate) conditions.push(lte(vouchers.voucherDate, filters.endDate));
  addCommonItemFilters(
    conditions,
    filters,
    filters.locationIds.length > 0 ? inArray(creditNoteItems.locationId, filters.locationIds) : undefined,
    filters.search ? [punctuationInsensitiveSearch(vouchers.voucherNumber, filters.search)] : []
  );
  return db
    .select({
      periodKey,
      stockOutQty: sql<string>`COALESCE(SUM((${sign}) * ${creditNoteItems.quantity}), 0)`,
      stockOutValue: sql<string>`COALESCE(SUM((${sign}) * ${inventoryValue}), 0)`,
      totalSales: sql<string>`COALESCE(SUM((${sign}) * ${creditNoteItems.totalValue}), 0)`,
      costOfSales: sql<string>`COALESCE(SUM((${sign}) * ${inventoryValue}), 0)`,
      costProfit: sql<string>`COALESCE(SUM((${sign}) * ${noteProfit}), 0)`,
    })
    .from(creditNoteItems)
    .innerJoin(vouchers, eq(creditNoteItems.voucherId, vouchers.id))
    .innerJoin(stockItems, eq(creditNoteItems.stockItemId, stockItems.id))
    .innerJoin(locations, eq(creditNoteItems.locationId, locations.id))
    .leftJoin(stockGroups, eq(stockItems.stockGroupId, stockGroups.id))
    .where(and(...conditions))
    .groupBy(periodKey)
    .execute();
}

function mergeAggregateRows(
  buckets: Map<string, MutableMetrics>,
  rows: AggregateRow[],
  fields: Array<keyof MutableMetrics>
): void {
  for (const row of rows) {
    if (!row.periodKey) continue;
    const bucket = buckets.get(row.periodKey) ?? emptyMetrics();
    for (const field of fields) bucket[field] = bucket[field].plus(decimal(row[field]));
    buckets.set(row.periodKey, bucket);
  }
}

function historicalRowMatchesFilters(row: HistoricalInventoryRow, filters: StockInSalesReportFilters): boolean {
  // Parsed by the route as an id list; checked again so a tampered query value
  // can never reach the array methods (the same guard search has below).
  if (
    Array.isArray(filters.stockGroupIds) &&
    filters.stockGroupIds.length > 0 &&
    !filters.stockGroupIds.includes(Number(row.stockGroupId))
  )
    return false;
  // A string by now (the routes take the first value and parse it with Zod);
  // checked again so a repeated ?search= can never reach the string methods.
  if (typeof filters.search !== "string" || !filters.search) return true;
  return searchAny(filters.search, row.stockItemCode, row.stockItemName, row.stockGroupName, row.stockGroupCode);
}

async function getOpeningBalance(filters: StockInSalesReportFilters, asOfDate: string): Promise<InventoryBalance> {
  const balances: HistoricalInventoryRow[][] = await Promise.all(
    filters.locationIds.map((locationId) =>
      calculateHistoricalLocationInventory(locationId, filters.companyId, asOfDate)
    )
  );
  let quantity = ZERO;
  let value = ZERO;
  for (const locationRows of balances) {
    for (const row of locationRows) {
      if (!historicalRowMatchesFilters(row, filters)) continue;
      quantity = quantity.plus(decimal(row.quantity));
      value = value.plus(decimal(row.totalValue));
    }
  }
  return { quantity, value };
}

export async function getStockInSalesReport(filters: StockInSalesReportFilters): Promise<StockInSalesReportResult> {
  const [stockInRows, transferInRows, adjustmentRows, salesRows, transferOutRows, noteRows] = await Promise.all([
    getStockInRows(filters),
    getTransferInRows(filters),
    getAdjustmentRows(filters),
    getSalesRows(filters),
    getTransferOutRows(filters),
    getCreditAndDebitNoteRows(filters),
  ]);
  const buckets = new Map<string, MutableMetrics>();
  mergeAggregateRows(buckets, stockInRows, ["stockInQty", "stockInValue"]);

  // Internal location transfers are inventory movements, not new stock in or stock out.
  // Keep the queries available for transfer-specific reporting, but intentionally exclude
  // them from the Stock In & Sales movement totals shown in this report.
  void transferInRows;
  void transferOutRows;

  mergeAggregateRows(buckets, adjustmentRows, [
    "stockInQty",
    "stockInValue",
    "stockAdjustmentQty",
    "stockAdjustmentValue",
    "stockOutQty",
    "stockOutValue",
  ]);
  mergeAggregateRows(buckets, salesRows, ["stockOutQty", "stockOutValue", "totalSales", "costOfSales", "costProfit"]);
  mergeAggregateRows(buckets, noteRows, ["stockOutQty", "stockOutValue", "totalSales", "costOfSales", "costProfit"]);

  const observedKeys = Array.from(buckets.keys()).sort();
  if (observedKeys.length === 0 && !filters.startDate) {
    const zeroPublic = toMetrics(emptyMetrics(), { quantity: ZERO, value: ZERO });
    return {
      generatedAt: new Date().toISOString(),
      filters: reportFilters(filters),
      summary: zeroPublic,
      rows: [],
      rowCount: 0,
    };
  }

  const firstKey = filters.startDate ? keyForDate(filters.startDate, filters.grouping) : observedKeys[0];
  const lastKey = filters.endDate
    ? keyForDate(filters.endDate, filters.grouping)
    : (observedKeys[observedKeys.length - 1] ?? firstKey);
  const periodKeys = enumeratePeriodKeys(firstKey, lastKey, filters.grouping);
  for (const key of periodKeys) if (!buckets.has(key)) buckets.set(key, emptyMetrics());

  const chronologicalBuckets = periodKeys.map((periodKey) => ({
    periodKey,
    metrics: buckets.get(periodKey) ?? emptyMetrics(),
    ...getPeriodBounds(periodKey, filters.grouping),
  }));
  const openingDate = previousDay(filters.startDate ?? chronologicalBuckets[0].periodStart);
  let runningOpening = await getOpeningBalance(filters, openingDate);

  const chronologicalRows = chronologicalBuckets.map(
    ({ periodKey, periodStart, periodEnd, metrics }): StockInSalesReportRow => {
      const publicMetrics = toMetrics(metrics, runningOpening);
      const row = { periodKey, periodStart, periodEnd, ...publicMetrics };
      runningOpening = {
        quantity: decimal(publicMetrics.closingStockQty),
        value: decimal(publicMetrics.closingStockValue),
      };
      return row;
    }
  );

  const filteredChronologicalRows = chronologicalRows.filter((row) =>
    filters.profitFilter === "positive"
      ? row.costProfit > 0
      : filters.profitFilter === "negative"
        ? row.costProfit < 0
        : true
  );
  const rows = [...filteredChronologicalRows].sort((a, b) => b.periodKey.localeCompare(a.periodKey));

  const summary = summarizeStockInSalesRows(filteredChronologicalRows);

  return {
    generatedAt: new Date().toISOString(),
    filters: reportFilters(filters),
    summary,
    rows,
    rowCount: rows.length,
  };
}
