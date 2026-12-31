// Extracted from ./buildSmartTransferPreview.ts
import { businessToday } from "../../lib/dateUtils";
import { and, eq, gte, inArray, isNull, lte } from "drizzle-orm";
import { db } from "../../db";
import { inventory, salesItems, stockItems, vouchers } from "@shared/schema";
import { loadOtwStockByItem, type OtwContainerDetail } from "../stock-transfer-analysis/stockTransferAnalysis";
import { analyzeLastTwoMultiSourceTransfers } from "./smartTransferHistoryAnalysis";
import { roundNumber } from "../shared/smartTransferPerformance";
import {
  parseQuantity,
  uniquePositiveIds,
  wholeNonNegative,
  type SmartTransferPreviewOptions,
  type SmartTransferPreviewResult,
  type SmartTransferSourceStock,
} from "./allocateWholeUnitsByWeight";

export async function loadSmartTransferPreviewInputs(
  targetQuantity: number,
  companyId: number,
  options: SmartTransferPreviewOptions,
  sourceLocationIds: number[],
  destinationLocationId: number
) {
  const autoTarget = !targetQuantity || targetQuantity <= 0;
  const requestedTarget = wholeNonNegative(targetQuantity);
  if (!Number.isInteger(companyId) || companyId <= 0) throw new Error("A valid company is required");

  const includeOtw = options.includeOtw !== false;
  const targetCoverageDays = Math.min(180, Math.max(1, wholeNonNegative(options.targetCoverageDays ?? 21)));
  const asOfDate = options.asOfDate ?? businessToday();
  const stockGroupIds = uniquePositiveIds(options.stockGroupIds);
  const categoryIds = uniquePositiveIds(options.categoryIds);

  const history = await analyzeLastTwoMultiSourceTransfers(companyId, sourceLocationIds, destinationLocationId, {
    asOfDate,
  });

  const warnings: string[] = [];
  if (!history.olderTransfer) {
    warnings.push("Only one completed historical transfer was found; the preview uses that transfer and later sales.");
  } else if (history.newerTransfer && history.olderTransfer.transferId === history.newerTransfer.transferId) {
    warnings.push("Fewer than 4 completed transfers were found; the preview uses all available history.");
  }

  if (history.items.length === 0) {
    return {
      done: true as const,
      value: {
        readOnly: true,
        generatedAt: new Date().toISOString(),
        companyId,
        destinationLocationId,
        destinationLocationName: history.destinationLocationName,
        sourceLocationIds: history.selectedSourceLocationIds,
        sourceLocationNames: history.selectedSourceLocationNames,
        targetQuantity: requestedTarget,
        achievedQuantity: 0,
        shortfallQuantity: requestedTarget,
        shortfall: true,
        includeOtw,
        targetCoverageDays,
        stockGroupIds,
        categoryIds,
        lines: [],
        excludedItems: [],
        totalsBySource: [],
        history,
        warnings: [...warnings, "No qualifying historical transfer items were available for allocation."],
        summary: `No smart transfer preview could be generated for ${history.destinationLocationName}.`,
      } satisfies Awaited<Promise<SmartTransferPreviewResult>>,
    };
  }

  const stockItemIds = history.items.map((item) => item.stockItemId);
  const [itemRows, sourceInventoryRows, otwResult] = await Promise.all([
    db
      .select({
        id: stockItems.id,
        name: stockItems.name,
        code: stockItems.code,
        uom: stockItems.uom,
        stockGroupId: stockItems.stockGroupId,
        categoryId: stockItems.categoryId,
      })
      .from(stockItems)
      .where(
        and(
          eq(stockItems.companyId, companyId),
          inArray(stockItems.id, stockItemIds),
          eq(stockItems.active, true),
          isNull(stockItems.deletedAt)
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
          inArray(inventory.locationId, history.selectedSourceLocationIds)
        )
      ),
    includeOtw
      ? loadOtwStockByItem(companyId, destinationLocationId)
      : Promise.resolve({
          otwQtyByItem: new Map<number, number>(),
          otwDetailsByItem: new Map<number, OtwContainerDetail[]>(),
        }),
  ]);

  const itemMetaById = new Map(itemRows.map((item) => [item.id, item]));
  const sourceNameById = new Map(
    history.selectedSourceLocationIds.map((id, index) => [id, history.selectedSourceLocationNames[index]])
  );
  const sourceStocksByItem = new Map<number, SmartTransferSourceStock[]>();

  // Fetch recent sales at source locations (last 30 days) to reserve stock for
  // items actively selling at the warehouse itself so we don't drain it.
  const thirtyDaysAgo = (() => {
    const d = new Date(`${asOfDate}T00:00:00.000Z`);
    d.setDate(d.getDate() - 30);
    return d.toISOString().slice(0, 10);
  })();
  const sourceSalesRows =
    stockItemIds.length > 0
      ? await db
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
              inArray(vouchers.locationId, history.selectedSourceLocationIds),
              inArray(salesItems.stockItemId, stockItemIds),
              gte(vouchers.voucherDate, thirtyDaysAgo),
              lte(vouchers.voucherDate, asOfDate)
            )
          )
      : [];

  // Build a map of (stockItemId, locationId) → total units sold in last 30 days at source
  const sourceSalesMap = new Map<string, number>();
  for (const row of sourceSalesRows) {
    const key = `${row.stockItemId}:${row.locationId}`;
    sourceSalesMap.set(key, (sourceSalesMap.get(key) ?? 0) + parseQuantity(row.quantity));
  }

  calculateSourceAvailability({
    sourceInventoryRows,
    sourceSalesMap,
    targetCoverageDays,
    sourceStocksByItem,
    sourceNameById,
  });
  return {
    done: false as const,
    autoTarget,
    requestedTarget,
    includeOtw,
    targetCoverageDays,
    stockGroupIds,
    categoryIds,
    history,
    warnings,
    otwResult,
    itemMetaById,
    sourceStocksByItem,
  };
}

function calculateSourceAvailability({
  sourceInventoryRows,
  sourceSalesMap,
  targetCoverageDays,
  sourceStocksByItem,
  sourceNameById,
}: {
  sourceInventoryRows: { stockItemId: number; locationId: number; quantity: string; averageRate: string }[];
  sourceSalesMap: Map<string, number>;
  targetCoverageDays: number;
  sourceStocksByItem: Map<number, SmartTransferSourceStock[]>;
  sourceNameById: Map<number, string>;
}) {
  for (const row of sourceInventoryRows) {
    const currentStock = wholeNonNegative(parseQuantity(row.quantity));
    // Reserve stock for local source sales: keep enough for the next coverage period
    const sourceSalesQty = sourceSalesMap.get(`${row.stockItemId}:${row.locationId}`) ?? 0;
    const sourceDailyRate = sourceSalesQty / 30;
    const localReserve = sourceDailyRate > 0.1 ? Math.ceil(sourceDailyRate * Math.min(targetCoverageDays, 14)) : 0;
    const availableQty = Math.max(0, currentStock - localReserve);
    const list = sourceStocksByItem.get(row.stockItemId) ?? [];
    list.push({
      sourceLocationId: row.locationId,
      sourceLocationName: sourceNameById.get(row.locationId) ?? `Location #${row.locationId}`,
      currentStock,
      reserveQty: localReserve,
      availableQty,
      averageRate: roundNumber(parseQuantity(row.averageRate), 2),
    });
    sourceStocksByItem.set(row.stockItemId, list);
  }
}
