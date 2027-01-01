// Extracted from ./smartTransferSourceOptimization.ts
import { businessToday } from "../../lib/dateUtils";
import { and, eq, gte, inArray, isNull, lte, sql } from "drizzle-orm";
import { db } from "../../db";
import { inventory, salesItems, stockTransferItems, stockTransferVouchers, vouchers } from "@shared/schema";
import { buildSmartTransferForecastPreview } from "./smartTransferForecasting";
import type { SmartTransferPreviewOptions } from "./smartTransferAllocation";
import { isoDaysAgo, type SmartTransferSourceOptimizedResult } from "./calculateSourceSales";

export async function loadSourceOptimizationInputs(
  companyId: number,
  sourceLocationIds: number[],
  destinationLocationId: number,
  targetQuantity: number,
  options: SmartTransferPreviewOptions
) {
  const base = await buildSmartTransferForecastPreview(
    companyId,
    sourceLocationIds,
    destinationLocationId,
    targetQuantity,
    options
  );

  if (base.lines.length === 0) {
    return {
      done: true as const,
      value: {
        ...base,
        sourceOptimizationVersion: 2,
        lines: [],
        summary: `${base.summary} Phase 2 had no source allocations to optimize.`,
      } satisfies Awaited<Promise<SmartTransferSourceOptimizedResult>>,
    };
  }

  const asOfDate = options.asOfDate ?? businessToday();
  const sevenDayStart = isoDaysAgo(asOfDate, 6);
  const thirtyDayStart = isoDaysAgo(asOfDate, 29);
  const ninetyDayStart = isoDaysAgo(asOfDate, 89);
  const routeStart = isoDaysAgo(asOfDate, 179);
  const selectedSourceIds = base.sourceLocationIds;
  const stockItemIds = Array.from(new Set(base.lines.map((line) => line.stockItemId)));
  const sourceNameById = new Map(
    base.sourceLocationIds.map((id, index) => [id, base.sourceLocationNames[index] ?? `Location #${id}`])
  );
  const resolvedSourceLocationId = sql<number>`COALESCE(${stockTransferItems.sourceLocationId}, ${stockTransferVouchers.sourceLocationId})`;

  const [sourceInventoryRows, sourceSalesRows, pendingRows, routeRows] = await Promise.all([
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
          inArray(vouchers.locationId, selectedSourceIds),
          inArray(salesItems.stockItemId, stockItemIds),
          gte(vouchers.voucherDate, ninetyDayStart),
          lte(vouchers.voucherDate, asOfDate)
        )
      ),
    db
      .select({
        stockItemId: stockTransferItems.stockItemId,
        sourceLocationId: resolvedSourceLocationId,
        quantity: stockTransferItems.quantity,
      })
      .from(stockTransferItems)
      .innerJoin(stockTransferVouchers, eq(stockTransferItems.transferId, stockTransferVouchers.id))
      .innerJoin(vouchers, eq(stockTransferVouchers.voucherId, vouchers.id))
      .where(
        and(
          eq(vouchers.companyId, companyId),
          inArray(vouchers.voucherType, ["Stock Transfer", "StockTransfer"]),
          isNull(vouchers.deletedAt),
          eq(stockTransferVouchers.inventoryApplied, false),
          inArray(stockTransferItems.stockItemId, stockItemIds),
          inArray(resolvedSourceLocationId, selectedSourceIds)
        )
      ),
    db
      .select({
        stockItemId: stockTransferItems.stockItemId,
        sourceLocationId: resolvedSourceLocationId,
        quantity: stockTransferItems.quantity,
        transferId: stockTransferVouchers.id,
      })
      .from(stockTransferItems)
      .innerJoin(stockTransferVouchers, eq(stockTransferItems.transferId, stockTransferVouchers.id))
      .innerJoin(vouchers, eq(stockTransferVouchers.voucherId, vouchers.id))
      .where(
        and(
          eq(vouchers.companyId, companyId),
          inArray(vouchers.voucherType, ["Stock Transfer", "StockTransfer"]),
          eq(vouchers.optional, false),
          isNull(vouchers.deletedAt),
          eq(stockTransferVouchers.inventoryApplied, true),
          eq(stockTransferVouchers.destinationLocationId, destinationLocationId),
          inArray(stockTransferItems.stockItemId, stockItemIds),
          inArray(resolvedSourceLocationId, selectedSourceIds),
          gte(vouchers.voucherDate, routeStart),
          lte(vouchers.voucherDate, asOfDate)
        )
      ),
  ]);
  return {
    done: false as const,
    base,
    sevenDayStart,
    thirtyDayStart,
    sourceNameById,
    sourceInventoryRows,
    sourceSalesRows,
    pendingRows,
    routeRows,
  };
}
