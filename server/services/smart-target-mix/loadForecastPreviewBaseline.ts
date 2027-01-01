// Extracted from ./buildSmartTransferForecastPreview.ts
import { businessToday } from "../../lib/dateUtils";
import { and, eq, gte, inArray, isNull, lte } from "drizzle-orm";
import { db } from "../../db";
import { inventory, salesItems, vouchers } from "@shared/schema";
import {
  buildSmartTransferPreview,
  type SmartTransferPreviewLine,
  type SmartTransferPreviewOptions,
  type SmartTransferSourceStock,
} from "./smartTransferAllocation";
import { loadOtwStockByItem, type OtwContainerDetail } from "../stock-transfer-analysis/stockTransferAnalysis";
import { roundNumber } from "../shared/smartTransferPerformance";
import {
  calculateOtwMetrics,
  calculateWeightedForecastRate,
  isoDaysAgo,
  parseQuantity,
  wholeNonNegative,
  type OtwForecastMetrics,
  type SalesWindowMetrics,
  type SmartTransferForecastPreviewResult,
} from "./calculateWeightedForecastRate";
import { historicalNeedFloor } from "./smartTransferForecastingBuildForecastReason";

export async function loadForecastPreviewBaseline(
  targetQuantity: number,
  companyId: number,
  sourceLocationIds: number[],
  destinationLocationId: number,
  options: SmartTransferPreviewOptions
) {
  const autoTarget = !targetQuantity || targetQuantity <= 0;
  // Ask the existing engine for its full auto-sized candidate set first. This
  // prevents an explicit target from hiding lower-ranked candidates before the
  // Phase 1 score has a chance to compare and re-rank them.
  const base = await buildSmartTransferPreview(companyId, sourceLocationIds, destinationLocationId, 0, options);
  if (base.lines.length === 0) {
    const resolveRequestedTarget = () => (autoTarget ? base.targetQuantity : wholeNonNegative(targetQuantity));
    const requestedTarget = resolveRequestedTarget();
    return {
      done: true as const,
      value: {
        ...base,
        forecastingVersion: 1,
        targetQuantity: requestedTarget,
        achievedQuantity: 0,
        shortfallQuantity: requestedTarget,
        shortfall: requestedTarget > 0,
        lines: [],
        summary: `${base.summary} Phase 1 forecasting found no allocated lines to re-rank.`,
      } satisfies Awaited<Promise<SmartTransferForecastPreviewResult>>,
    };
  }

  const asOfDate = options.asOfDate ?? businessToday();
  const targetCoverageDays = base.targetCoverageDays;
  const representativeByItem = new Map<number, SmartTransferPreviewLine>();
  for (const line of base.lines) {
    if (!representativeByItem.has(line.stockItemId)) representativeByItem.set(line.stockItemId, line);
  }
  const stockItemIds = Array.from(representativeByItem.keys());
  const selectedSourceIds = base.sourceLocationIds;
  const sourceNameById = new Map(
    base.sourceLocationIds.map((id, index) => [id, base.sourceLocationNames[index] ?? `Location #${id}`])
  );

  const ninetyDayStart = isoDaysAgo(asOfDate, 89);
  const thirtyDayStart = isoDaysAgo(asOfDate, 29);
  const sevenDayStart = isoDaysAgo(asOfDate, 6);

  const resolveOptionsIncludeOtwPromise = () =>
    options.includeOtw === false
      ? Promise.resolve({
          otwQtyByItem: new Map<number, number>(),
          otwDetailsByItem: new Map<number, OtwContainerDetail[]>(),
        })
      : loadOtwStockByItem(companyId, destinationLocationId);
  const [destinationSalesRows, sourceInventoryRows, sourceSalesRows, otwResult] = await Promise.all([
    db
      .select({
        stockItemId: salesItems.stockItemId,
        voucherDate: vouchers.voucherDate,
        quantity: salesItems.quantity,
      })
      .from(salesItems)
      .innerJoin(vouchers, eq(salesItems.voucherId, vouchers.id))
      .where(
        and(
          eq(vouchers.companyId, companyId),
          eq(vouchers.voucherType, "Sales"),
          eq(vouchers.optional, false),
          isNull(vouchers.deletedAt),
          eq(vouchers.locationId, destinationLocationId),
          inArray(salesItems.stockItemId, stockItemIds),
          gte(vouchers.voucherDate, ninetyDayStart),
          lte(vouchers.voucherDate, asOfDate)
        )
      ),
    db
      .select({
        stockItemId: inventory.stockItemId,
        locationId: inventory.locationId,
        quantity: inventory.quantity,
        averageRate: inventory.averageRate,
      })
      .from(inventory)
      .where(
        and(
          eq(inventory.companyId, companyId),
          inArray(inventory.stockItemId, stockItemIds),
          inArray(inventory.locationId, selectedSourceIds)
        )
      ),
    db
      .select({
        stockItemId: salesItems.stockItemId,
        locationId: vouchers.locationId,
        quantity: salesItems.quantity,
      })
      .from(salesItems)
      .innerJoin(vouchers, eq(salesItems.voucherId, vouchers.id))
      .where(
        and(
          eq(vouchers.companyId, companyId),
          eq(vouchers.voucherType, "Sales"),
          eq(vouchers.optional, false),
          isNull(vouchers.deletedAt),
          inArray(vouchers.locationId, selectedSourceIds),
          inArray(salesItems.stockItemId, stockItemIds),
          gte(vouchers.voucherDate, thirtyDayStart),
          lte(vouchers.voucherDate, asOfDate)
        )
      ),
    resolveOptionsIncludeOtwPromise(),
  ]);
  const salesByItem = new Map<number, Array<{ date: string; quantity: number }>>();
  for (const row of destinationSalesRows) {
    const list = salesByItem.get(row.stockItemId) ?? [];
    list.push({ date: row.voucherDate, quantity: parseQuantity(row.quantity) });
    salesByItem.set(row.stockItemId, list);
  }

  const sourceSalesMap = new Map<string, number>();
  indexSourceSales(sourceSalesRows, sourceSalesMap);

  const sourceStocksByItem = new Map<number, SmartTransferSourceStock[]>();
  indexSourceInventory(sourceInventoryRows, sourceSalesMap, targetCoverageDays, sourceStocksByItem, sourceNameById);

  const preliminary: Array<{
    representative: SmartTransferPreviewLine;
    sourceStocks: SmartTransferSourceStock[];
    totalAvailable: number;
    sales: SalesWindowMetrics;
    otw: OtwForecastMetrics;
    daysUntilStockout: number | null;
    weightedEffectiveDestinationStock: number;
    calculatedNeed: number;
  }> = [];
  for (const [stockItemId, representative] of representativeByItem.entries()) {
    const itemSales = salesByItem.get(stockItemId) ?? [];
    const sales7 = itemSales.filter((sale) => sale.date >= sevenDayStart).reduce((sum, sale) => sum + sale.quantity, 0);
    const sales30 = itemSales
      .filter((sale) => sale.date >= thirtyDayStart)
      .reduce((sum, sale) => sum + sale.quantity, 0);
    const sales90 = itemSales.reduce((sum, sale) => sum + sale.quantity, 0);
    const sales = calculateWeightedForecastRate(
      sales7,
      sales30,
      sales90,
      representative.latestSalesPerDay,
      representative.averageSalesPerDay
    );
    const resolveDaysUntilStockout = () =>
      sales.forecastRate > 0 ? representative.destinationStock / sales.forecastRate : null;
    const daysUntilStockout = resolveDaysUntilStockout();
    const otw = calculateOtwMetrics(
      otwResult.otwDetailsByItem.get(stockItemId) ?? [],
      asOfDate,
      daysUntilStockout,
      targetCoverageDays
    );
    const weightedEffectiveDestinationStock = Math.max(0, representative.destinationStock + otw.weightedQty);
    const resolveForecastCoverageDays = () =>
      sales.forecastRate > 0 ? weightedEffectiveDestinationStock / sales.forecastRate : null;
    const forecastCoverageDays = resolveForecastCoverageDays();
    const resolveForecastNeed = () =>
      sales.forecastRate > 0
        ? Math.max(0, Math.ceil(sales.forecastRate * targetCoverageDays - weightedEffectiveDestinationStock))
        : 0;
    const forecastNeed = resolveForecastNeed();
    const historicalFloor = historicalNeedFloor(
      representative,
      sales.trend,
      forecastCoverageDays !== null && forecastCoverageDays >= targetCoverageDays
    );
    const calculatedNeed = Math.max(forecastNeed, historicalFloor);
    const sourceStocks = (sourceStocksByItem.get(stockItemId) ?? [])
      .slice()
      .sort(
        (a, b) =>
          b.availableQty - a.availableQty ||
          a.sourceLocationName.localeCompare(b.sourceLocationName) ||
          a.sourceLocationId - b.sourceLocationId
      );
    const totalAvailable = sourceStocks.reduce((sum, source) => sum + source.availableQty, 0);
    const matchesCalculatedNeedTotalAvailable = () => calculatedNeed <= 0 || totalAvailable <= 0;
    if (matchesCalculatedNeedTotalAvailable()) continue;
    preliminary.push({
      representative,
      sourceStocks,
      totalAvailable,
      sales,
      otw,
      daysUntilStockout,
      weightedEffectiveDestinationStock,
      calculatedNeed,
    });
  }
  return { done: false as const, autoTarget, base, targetCoverageDays, preliminary };
}
function indexSourceInventory(
  sourceInventoryRows: { stockItemId: number; locationId: number; quantity: string; averageRate: string }[],
  sourceSalesMap: Map<string, number>,
  targetCoverageDays: number,
  sourceStocksByItem: Map<number, SmartTransferSourceStock[]>,
  sourceNameById: Map<number, string>
) {
  for (const row of sourceInventoryRows) {
    const currentStock = wholeNonNegative(parseQuantity(row.quantity));
    if (currentStock <= 0) continue;
    const sourceSalesQty = sourceSalesMap.get(`${row.stockItemId}:${row.locationId}`) ?? 0;
    const sourceDailyRate = sourceSalesQty / 30;
    const reserveQty = sourceDailyRate > 0.1 ? Math.ceil(sourceDailyRate * Math.min(targetCoverageDays, 14)) : 0;
    const availableQty = Math.max(0, currentStock - reserveQty);
    if (availableQty <= 0) continue;
    const list = sourceStocksByItem.get(row.stockItemId) ?? [];
    list.push({
      sourceLocationId: row.locationId,
      sourceLocationName: sourceNameById.get(row.locationId) ?? `Location #${row.locationId}`,
      currentStock,
      reserveQty,
      availableQty,
      averageRate: roundNumber(parseQuantity(row.averageRate), 2),
    });
    sourceStocksByItem.set(row.stockItemId, list);
  }
}

function indexSourceSales(
  sourceSalesRows: { stockItemId: number; locationId: number | null; quantity: string }[],
  sourceSalesMap: Map<string, number>
) {
  for (const row of sourceSalesRows) {
    if (!row.locationId) continue;
    const key = `${row.stockItemId}:${row.locationId}`;
    sourceSalesMap.set(key, (sourceSalesMap.get(key) ?? 0) + parseQuantity(row.quantity));
  }
}
