// Extracted from ./buildStockItemMonthVoucherRows.ts
import type { Request, Response } from "express";
import { db } from "../../db";
import { storage } from "../../storage";
import {
  containers,
  poLineItems,
  purchaseOrders,
  salesItems,
  stockAdjustmentItems,
  stockAdjustmentVouchers,
  vouchers,
} from "@shared/schema";
import { and, eq, isNull, sql } from "drizzle-orm";
import type Decimal from "decimal.js";
import { toMoney } from "../../lib/money";
import { ZERO } from "./registerStockItemMonthlySummaryRoutes";
import { sendNoCompanySelected } from "../../lib/noCompanySelected";

export async function loadStockItemMonthOpening(req: Request, res: Response) {
  const stockItemId = parseInt(req.params.id);
  const year = parseInt(req.params.year);
  const month = parseInt(req.params.month);
  const companyId = req.session.currentCompanyId;

  if (!companyId) {
    return {
      done: true as const,
      value: { done: true as const, value: sendNoCompanySelected(res) },
    };
  }

  const stockItem = await storage.getStockItemById(stockItemId);
  if (!stockItem || stockItem.companyId !== companyId) {
    return {
      done: true as const,
      value: { done: true as const, value: res.status(404).json({ message: "Stock item not found" }) },
    };
  }

  // Calculate the first day of the selected month for opening balance cutoff
  const monthStart = new Date(year, month - 1, 1);
  const monthStartStr = monthStart.toISOString().split("T")[0];

  // ============ CALCULATE OPENING BALANCE (all transactions BEFORE selected month) ============
  let openingQty: Decimal = ZERO;
  let openingValue: Decimal = ZERO;

  // Opening from PO Line Items
  const priorPOItems = await db
    .select({
      quantity: poLineItems.quantity,
      lineTotal: poLineItems.lineTotal,
    })
    .from(poLineItems)
    .innerJoin(purchaseOrders, eq(poLineItems.poId, purchaseOrders.id))
    .innerJoin(containers, eq(purchaseOrders.containerId, containers.id))
    .where(
      and(
        eq(poLineItems.stockItemId, stockItemId),
        eq(purchaseOrders.companyId, companyId),
        sql`${purchaseOrders.createdAt} < ${monthStartStr}::date`
      )
    );

  for (const item of priorPOItems) {
    openingQty = openingQty.plus(toMoney(item.quantity));
    openingValue = openingValue.plus(toMoney(item.lineTotal));
  }

  // Stock transfers before the month move stock between locations and net to
  // zero for the company-wide view, so they do not enter the opening balance.

  // Opening from Stock Adjustments (Production adds, Consumption subtracts)
  const priorAdjustments = await db
    .select({
      quantity: stockAdjustmentItems.quantity,
      totalAmount: stockAdjustmentItems.totalAmount,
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
        sql`${vouchers.voucherDate}::date < ${monthStartStr}::date`
      )
    );

  // totalAmount is already signed (positive for production, negative for consumption)
  // Just add the signed values directly
  for (const item of priorAdjustments) {
    openingQty = openingQty.plus(toMoney(item.quantity));
    openingValue = openingValue.plus(toMoney(item.totalAmount));
  }

  // Opening from Sales (reduces stock)
  const priorSales = await db
    .select({
      quantity: salesItems.quantity,
      totalCost: salesItems.totalCost,
    })
    .from(salesItems)
    .innerJoin(vouchers, eq(salesItems.voucherId, vouchers.id))
    .where(
      and(
        eq(salesItems.stockItemId, stockItemId),
        eq(vouchers.companyId, companyId),
        isNull(vouchers.deletedAt),
        eq(vouchers.optional, false),
        sql`${vouchers.voucherDate}::date < ${monthStartStr}::date`
      )
    );

  for (const item of priorSales) {
    openingQty = openingQty.minus(toMoney(item.quantity));
    openingValue = openingValue.minus(toMoney(item.totalCost));
  }

  const openingRate = openingQty.gt(0) ? openingValue.div(openingQty) : ZERO;
  const opening = { qty: openingQty.toNumber(), rate: openingRate.toNumber(), value: openingValue.toNumber() };

  // ============ COLLECT CURRENT MONTH TRANSACTIONS ============
  const transactions: Array<{
    date: string;
    particulars: string;
    vchType: string;
    voucherId: number;
    poId?: number;
    inwardQty: number;
    inwardRate: number;
    inwardValue: number;
    outwardQty: number;
    outwardRate: number;
    outwardValue: number;
    isOpeningBalance?: boolean;
    isPOS?: boolean;
    posSellingRate?: number;
    posSellingValue?: number;
  }> = [];

  // 1. PO Line Items (Inwards)
  const poItems = await db
    .select({
      date: purchaseOrders.createdAt,
      poId: purchaseOrders.id,
      poNumber: purchaseOrders.poNumber,
      containerNumber: containers.containerNumber,
      quantity: poLineItems.quantity,
      rate: poLineItems.rate,
      lineTotal: poLineItems.lineTotal,
    })
    .from(poLineItems)
    .innerJoin(purchaseOrders, eq(poLineItems.poId, purchaseOrders.id))
    .innerJoin(containers, eq(purchaseOrders.containerId, containers.id))
    .where(
      and(
        eq(poLineItems.stockItemId, stockItemId),
        eq(purchaseOrders.companyId, companyId),
        sql`EXTRACT(YEAR FROM ${purchaseOrders.createdAt}) = ${year}`,
        sql`EXTRACT(MONTH FROM ${purchaseOrders.createdAt}) = ${month}`
      )
    )
    .orderBy(purchaseOrders.createdAt);

  for (const item of poItems) {
    transactions.push({
      date: item.date.toISOString().split("T")[0],
      particulars: item.containerNumber,
      vchType: "PURCHASE IMPORT",
      voucherId: 0,
      poId: item.poId,
      inwardQty: toMoney(item.quantity).toNumber(),
      inwardRate: toMoney(item.rate).toNumber(),
      inwardValue: toMoney(item.lineTotal).toNumber(),
      outwardQty: 0,
      outwardRate: 0,
      outwardValue: 0,
    });
  }
  return {
    done: false as const,
    stockItemId,
    year,
    month,
    companyId,
    stockItem,
    monthStartStr,
    openingQty,
    openingValue,
    opening,
    transactions,
  };
}
