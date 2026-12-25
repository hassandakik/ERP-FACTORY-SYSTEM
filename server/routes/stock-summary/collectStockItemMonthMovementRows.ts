// Extracted from ./buildStockItemMonthVoucherRows.ts
import { db } from "../../db";
import { storage } from "../../storage";
import {
  salesItems,
  stockAdjustmentItems,
  stockAdjustmentVouchers,
  stockTransferItems,
  stockTransferVouchers,
  vouchers,
} from "@shared/schema";
import { and, eq, isNull, sql } from "drizzle-orm";
import { toMoney } from "../../lib/money";
import { isStockAdjustmentIn } from "../../services/inventory/stockAdjustmentDirection";
import type { loadStockItemMonthOpening } from "./loadStockItemMonthOpening";

export async function collectStockItemMonthMovementRows({
  stockItemId,
  companyId,
  year,
  month,
  transactions,
}: Pick<
  Extract<Awaited<ReturnType<typeof loadStockItemMonthOpening>>, { done: false }>,
  "stockItemId" | "companyId" | "year" | "month" | "transactions"
>) {
  // 2. Stock Transfers
  const transferItems = await db
    .select({
      voucherDate: vouchers.voucherDate,
      voucherNumber: vouchers.voucherNumber,
      voucherId: vouchers.id,
      quantity: stockTransferItems.quantity,
      rate: stockTransferItems.rate,
      totalAmount: stockTransferItems.totalAmount,
      sourceLocationId: stockTransferItems.sourceLocationId,
      destinationLocationId: stockTransferVouchers.destinationLocationId,
      optional: vouchers.optional,
    })
    .from(stockTransferItems)
    .innerJoin(stockTransferVouchers, eq(stockTransferItems.transferId, stockTransferVouchers.id))
    .innerJoin(vouchers, eq(stockTransferVouchers.voucherId, vouchers.id))
    .where(
      and(
        eq(stockTransferItems.stockItemId, stockItemId),
        eq(vouchers.companyId, companyId),
        isNull(vouchers.deletedAt),
        eq(vouchers.optional, false),
        sql`EXTRACT(YEAR FROM ${vouchers.voucherDate}) = ${year}`,
        sql`EXTRACT(MONTH FROM ${vouchers.voucherDate}) = ${month}`
      )
    )
    .orderBy(vouchers.voucherDate);

  // Get location names for transfers
  const locationIds = new Set<number>();
  for (const item of transferItems) {
    if (item.sourceLocationId) locationIds.add(item.sourceLocationId);
    if (item.destinationLocationId) locationIds.add(item.destinationLocationId);
  }

  const locationMap: Record<number, string> = {};
  for (const locId of Array.from(locationIds)) {
    const loc = await storage.getLocationById(locId);
    if (loc) locationMap[locId] = loc.name;
  }

  for (const item of transferItems) {
    const qty = toMoney(item.quantity).toNumber();
    const rate = toMoney(item.rate).toNumber();
    const val = toMoney(item.totalAmount).toNumber();
    const resolveSourceName = () =>
      item.sourceLocationId ? locationMap[item.sourceLocationId] || "Unknown" : "Unknown";
    const sourceName = resolveSourceName();
    const destName = locationMap[item.destinationLocationId] || "Unknown";
    // Add as Outward from source
    transactions.push({
      date: item.voucherDate,
      particulars: `To ${destName}`,
      vchType: `Stock Transfer - ${sourceName}`,
      voucherId: item.voucherId,
      inwardQty: 0,
      inwardRate: 0,
      inwardValue: 0,
      outwardQty: qty,
      outwardRate: rate,
      outwardValue: val,
    });

    // Add as Inward to destination
    transactions.push({
      date: item.voucherDate,
      particulars: `From ${sourceName}`,
      vchType: `Stock Transfer - ${destName}`,
      voucherId: item.voucherId,
      inwardQty: qty,
      inwardRate: rate,
      inwardValue: val,
      outwardQty: 0,
      outwardRate: 0,
      outwardValue: 0,
    });
  }

  // 3. Stock Adjustments
  const adjustmentItems = await db
    .select({
      voucherDate: vouchers.voucherDate,
      voucherNumber: vouchers.voucherNumber,
      voucherId: vouchers.id,
      quantity: stockAdjustmentItems.quantity,
      rate: stockAdjustmentItems.rate,
      totalAmount: stockAdjustmentItems.totalAmount,
      adjustmentType: stockAdjustmentVouchers.adjustmentType,
      locationId: stockAdjustmentVouchers.locationId,
      optional: vouchers.optional,
    })
    .from(stockAdjustmentItems)
    .innerJoin(stockAdjustmentVouchers, eq(stockAdjustmentItems.adjustmentId, stockAdjustmentVouchers.id))
    .innerJoin(vouchers, eq(stockAdjustmentVouchers.voucherId, vouchers.id))
    .where(
      and(
        eq(stockAdjustmentItems.stockItemId, stockItemId),
        eq(vouchers.companyId, companyId),
        isNull(vouchers.deletedAt),
        eq(vouchers.optional, false),
        sql`EXTRACT(YEAR FROM ${vouchers.voucherDate}) = ${year}`,
        sql`EXTRACT(MONTH FROM ${vouchers.voucherDate}) = ${month}`
      )
    )
    .orderBy(vouchers.voucherDate);

  for (const item of adjustmentItems) {
    const rawQty = toMoney(item.quantity);
    const rawValue = toMoney(item.totalAmount).toNumber();
    const qty = rawQty.abs().toNumber();
    const rate = toMoney(item.rate).toNumber();
    const value = Math.abs(rawValue); // Use absolute value for outward
    const locName = locationMap[item.locationId] || (await storage.getLocationById(item.locationId))?.name || "Unknown";
    const isProduction = isStockAdjustmentIn(item.adjustmentType, rawQty);
    const buildTransactionsEntry = () => ({
      date: item.voucherDate,
      particulars: locName,
      vchType: isProduction ? "Production" : "Consumption",
      voucherId: item.voucherId,
      inwardQty: isProduction ? qty : 0,
      inwardRate: isProduction ? rate : 0,
      inwardValue: isProduction ? rawValue : 0, // Use raw (positive) value for production
      outwardQty: isProduction ? 0 : qty,
      outwardRate: isProduction ? 0 : rate,
      outwardValue: isProduction ? 0 : value, // Use absolute value for consumption
    });
    transactions.push(buildTransactionsEntry());
  }

  // 4. Sales (Outwards) - show each line item individually for this stock item
  const salesData = await db
    .select({
      voucherDate: vouchers.voucherDate,
      voucherNumber: vouchers.voucherNumber,
      voucherId: vouchers.id,
      locationId: vouchers.locationId,
      locationName: vouchers.locationName,
      quantity: salesItems.quantity,
      sellingPrice: salesItems.sellingPrice,
      totalSales: salesItems.totalSales,
      costPrice: salesItems.costPrice,
      totalCost: salesItems.totalCost,
      optional: vouchers.optional,
    })
    .from(salesItems)
    .innerJoin(vouchers, eq(salesItems.voucherId, vouchers.id))
    .where(
      and(
        eq(salesItems.stockItemId, stockItemId),
        eq(vouchers.companyId, companyId),
        isNull(vouchers.deletedAt),
        eq(vouchers.optional, false),
        sql`EXTRACT(YEAR FROM ${vouchers.voucherDate}) = ${year}`,
        sql`EXTRACT(MONTH FROM ${vouchers.voucherDate}) = ${month}`
      )
    )
    .orderBy(vouchers.voucherDate);
  return { salesData };
}
