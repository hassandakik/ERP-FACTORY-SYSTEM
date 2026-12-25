// Extracted from ./monthly-summary.ts
import { eq, and, or, isNull, sql } from "drizzle-orm";
import { db } from "../../db";
import type Decimal from "decimal.js";
import { toMoney } from "../../lib/money";
import {
  containers,
  containerOffloads,
  containerOffloadItems,
  purchaseOrders,
  poLineItems,
  vouchers,
  salesItems,
  stockTransferVouchers,
  stockTransferItems,
  stockAdjustmentVouchers,
  stockAdjustmentItems,
  creditNoteItems,
} from "@shared/schema";
import type { initLocationMonthlyBuckets } from "./initLocationMonthlyBuckets";

type Bucket = { inQty: Decimal; inVal: Decimal; outQty: Decimal; outVal: Decimal; soldQty: Decimal; soldVal: Decimal };

async function loadOffloadedItems(stockItemId: number, companyId: number, locationId: number, year: number) {
  // 5. Container Offloads at this location (Inwards - from PO imports)
  // Primary: use containerOffloadItems.totalValue — the exact dollar amount written to inventory.
  // This avoids the discrepancy between poLineItems.lineTotal + additionalCostPerBale and the
  // actual landed cost (which also includes PO freight via container.chargesTotal).
  return await db
    .select({
      offloadId: containerOffloads.id,
      month: sql<number>`EXTRACT(MONTH FROM ${containerOffloads.offloadedAt})`,
      quantity: containerOffloadItems.quantity,
      totalValue: containerOffloadItems.totalValue,
    })
    .from(containerOffloads)
    .innerJoin(containers, eq(containerOffloads.containerId, containers.id))
    .innerJoin(containerOffloadItems, eq(containerOffloadItems.offloadId, containerOffloads.id))
    .where(
      and(
        eq(containerOffloadItems.stockItemId, stockItemId),
        eq(containers.companyId, companyId),
        eq(containerOffloads.locationId, locationId),
        sql`EXTRACT(YEAR FROM ${containerOffloads.offloadedAt}) = ${year}`
      )
    );
}

export async function accumulateLocationMonthlyMovements({
  ZERO,
  stockItemId,
  companyId,
  year,
  locationId,
}: Pick<
  Extract<Awaited<ReturnType<typeof initLocationMonthlyBuckets>>, { done: false }>,
  "ZERO" | "stockItemId" | "companyId" | "year" | "locationId"
>) {
  const monthBuckets: Record<number, Bucket> = {};
  for (let m = 1; m <= 12; m++) {
    monthBuckets[m] = { inQty: ZERO, inVal: ZERO, outQty: ZERO, outVal: ZERO, soldQty: ZERO, soldVal: ZERO };
  }
  const addIn = (month: number, qty: Decimal, val: Decimal) => {
    monthBuckets[month].inQty = monthBuckets[month].inQty.plus(qty);
    monthBuckets[month].inVal = monthBuckets[month].inVal.plus(val);
  };
  const addOut = (month: number, qty: Decimal, val: Decimal) => {
    monthBuckets[month].outQty = monthBuckets[month].outQty.plus(qty);
    monthBuckets[month].outVal = monthBuckets[month].outVal.plus(val);
  };
  const addSale = (month: number, qty: Decimal, val: Decimal) => {
    monthBuckets[month].soldQty = monthBuckets[month].soldQty.plus(qty);
    monthBuckets[month].soldVal = monthBuckets[month].soldVal.plus(val);
  };

  // 1. Stock Transfers - In and Out based on source/destination matching this location
  const stockTransfers = await db
    .select({
      month: sql<number>`EXTRACT(MONTH FROM ${vouchers.voucherDate})`,
      quantity: stockTransferItems.quantity,
      totalAmount: stockTransferItems.totalAmount,
      sourceLocationId: stockTransferItems.sourceLocationId,
      destinationLocationId: stockTransferVouchers.destinationLocationId,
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
        or(
          eq(stockTransferItems.sourceLocationId, locationId),
          eq(stockTransferVouchers.destinationLocationId, locationId)
        )
      )
    );

  for (const row of stockTransfers) {
    const month = Number(row.month);
    const qty = toMoney(row.quantity);
    const val = toMoney(row.totalAmount);

    // Transfer OUT from this location (source = this location)
    if (row.sourceLocationId === locationId) addOut(month, qty, val);
    // Transfer IN to this location (destination = this location)
    if (row.destinationLocationId === locationId) addIn(month, qty, val);
  }

  // 2. Stock Adjustments at this location
  const stockAdjustments = await db
    .select({
      month: sql<number>`EXTRACT(MONTH FROM ${vouchers.voucherDate})`,
      quantity: stockAdjustmentItems.quantity,
      totalAmount: stockAdjustmentItems.totalAmount,
      adjustmentType: stockAdjustmentVouchers.adjustmentType,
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
        eq(stockAdjustmentVouchers.locationId, locationId),
        sql`EXTRACT(YEAR FROM ${vouchers.voucherDate}) = ${year}`
      )
    );

  accumulateStockAdjustments();

  // 3. Sales at this location (Outwards) — use totalCost (cost price) for inventory valuation
  const salesData = await db
    .select({
      month: sql<number>`EXTRACT(MONTH FROM ${vouchers.voucherDate})`,
      quantity: salesItems.quantity,
      totalCost: salesItems.totalCost,
      totalSales: salesItems.totalSales,
    })
    .from(salesItems)
    .innerJoin(vouchers, eq(salesItems.voucherId, vouchers.id))
    .where(
      and(
        eq(salesItems.stockItemId, stockItemId),
        eq(vouchers.companyId, companyId),
        isNull(vouchers.deletedAt),
        eq(vouchers.optional, false),
        eq(vouchers.locationId, locationId),
        sql`EXTRACT(YEAR FROM ${vouchers.voucherDate}) = ${year}`
      )
    );

  for (const row of salesData) {
    const month = Number(row.month);
    addOut(month, toMoney(row.quantity), toMoney(row.totalCost));
    addSale(month, toMoney(row.quantity), toMoney(row.totalSales));
  }

  // 4. Credit / Debit Note Items at this location
  // Credit Notes restore stock (INWARD), Debit Notes reduce stock (OUTWARD)
  const creditDebitNotes = await db
    .select({
      month: sql<number>`EXTRACT(MONTH FROM ${vouchers.voucherDate})`,
      quantity: creditNoteItems.quantity,
      inventoryCost: creditNoteItems.inventoryCost,
      noteType: vouchers.voucherType,
    })
    .from(creditNoteItems)
    .innerJoin(vouchers, eq(creditNoteItems.voucherId, vouchers.id))
    .where(
      and(
        eq(creditNoteItems.stockItemId, stockItemId),
        eq(creditNoteItems.locationId, locationId),
        eq(vouchers.companyId, companyId),
        isNull(vouchers.deletedAt),
        sql`EXTRACT(YEAR FROM ${vouchers.voucherDate}) = ${year}`
      )
    );

  for (const row of creditDebitNotes) {
    const month = Number(row.month);
    const qty = toMoney(row.quantity);
    const val = toMoney(row.inventoryCost).times(qty);
    if (row.noteType === "Credit Note") addIn(month, qty, val);
    else addOut(month, qty, val);
  }

  const modernOffloadData = await loadOffloadedItems(stockItemId, companyId, locationId, year);

  // Track which offload IDs were handled by the modern method to avoid double-counting
  const modernOffloadIds = new Set(modernOffloadData.map((r) => r.offloadId));

  for (const row of modernOffloadData) {
    const month = Number(row.month);
    addIn(month, toMoney(row.quantity), toMoney(row.totalValue));
  }

  // Legacy fallback: for older offloads without containerOffloadItems records
  const legacyOffloadData = await db
    .select({
      offloadId: containerOffloads.id,
      month: sql<number>`EXTRACT(MONTH FROM ${containerOffloads.offloadedAt})`,
      quantity: poLineItems.quantity,
      lineTotal: poLineItems.lineTotal,
      additionalCostPerBale: containerOffloads.additionalCostPerBale,
    })
    .from(containerOffloads)
    .innerJoin(containers, eq(containerOffloads.containerId, containers.id))
    .innerJoin(purchaseOrders, eq(purchaseOrders.containerId, containers.id))
    .innerJoin(poLineItems, eq(poLineItems.poId, purchaseOrders.id))
    .where(
      and(
        eq(poLineItems.stockItemId, stockItemId),
        eq(containers.companyId, companyId),
        eq(containerOffloads.locationId, locationId),
        sql`EXTRACT(YEAR FROM ${containerOffloads.offloadedAt}) = ${year}`
      )
    );

  for (const row of legacyOffloadData) {
    // Skip offloads already handled by the modern containerOffloadItems method
    if (modernOffloadIds.has(row.offloadId)) continue;
    const month = Number(row.month);
    const qty = toMoney(row.quantity);
    const additionalCost = toMoney(row.additionalCostPerBale).times(qty);
    addIn(month, qty, toMoney(row.lineTotal).plus(additionalCost));
  }
  return { monthBuckets };

  function accumulateStockAdjustments() {
    for (const row of stockAdjustments) {
      const month = Number(row.month);
      const qty = toMoney(row.quantity).abs();
      const val = toMoney(row.totalAmount).abs();
      if (row.adjustmentType === "Production" || toMoney(row.quantity).greaterThan(0)) addIn(month, qty, val);
      else addOut(month, qty, val);
    }
  }
}
