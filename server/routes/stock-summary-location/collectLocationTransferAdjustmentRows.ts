// Extracted from ./transactions.ts
import { postedVouchersOf } from "../stock-summary/postedStock";
import { eq, and, or, sql } from "drizzle-orm";
import { db } from "../../db";
import { storage } from "../../storage";
import {
  vouchers,
  stockTransferVouchers,
  stockTransferItems,
  stockAdjustmentVouchers,
  stockAdjustmentItems,
} from "@shared/schema";
import { parseMoneyInput, toMoney } from "../../lib/money";
import { isStockAdjustmentIn } from "../../services/inventory/stockAdjustmentDirection";
import type { computeLocationTransactionsOpening } from "./computeLocationTransactionsOpening";

export function finite(value: string | number | null | undefined): number {
  if (value === null || value === undefined || value === "") return 0;
  const parsed = typeof value === "number" ? value : (parseMoneyInput(value)?.toNumber() ?? NaN);
  return Number.isFinite(parsed) ? parsed : 0;
}

type TxRaw = {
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
  isPOS?: boolean;
  posSellingRate?: number;
  posSellingValue?: number;
};

export async function collectLocationTransferAdjustmentRows({
  stockItemId,
  companyId,
  startDate,
  endDate,
  locationId,
}: Pick<
  Extract<Awaited<ReturnType<typeof computeLocationTransactionsOpening>>, { done: false }>,
  "stockItemId" | "companyId" | "startDate" | "endDate" | "locationId"
>) {
  const txns: TxRaw[] = [];

  // Stock Transfers
  const rangeTransfers = await db
    .select({
      voucherDate: vouchers.voucherDate,
      voucherId: vouchers.id,
      quantity: stockTransferItems.quantity,
      rate: stockTransferItems.rate,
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
        postedVouchersOf(companyId),
        sql`${vouchers.voucherDate}::date >= ${startDate}::date`,
        sql`${vouchers.voucherDate}::date <= ${endDate}::date`,
        or(
          eq(stockTransferItems.sourceLocationId, locationId),
          eq(stockTransferVouchers.destinationLocationId, locationId)
        )
      )
    )
    .orderBy(vouchers.voucherDate);
  const locIds = new Set<number>();
  for (const t of rangeTransfers) {
    if (t.sourceLocationId) locIds.add(t.sourceLocationId);
    if (t.destinationLocationId) locIds.add(t.destinationLocationId);
  }
  const locMap: Record<number, string> = {};
  for (const lid of Array.from(locIds)) {
    const l = await storage.getLocationById(lid);
    if (l) locMap[lid] = l.name;
  }
  for (const t of rangeTransfers) {
    const q = finite(t.quantity);
    const rate = Math.max(finite(t.rate), 0);
    const value = Math.max(finite(t.totalAmount), 0);
    const resolveSrcName = () => (t.sourceLocationId ? locMap[t.sourceLocationId] || "Unknown" : "Unknown");
    const srcName = resolveSrcName();
    const dstName = locMap[t.destinationLocationId] || "Unknown";
    if (t.sourceLocationId === locationId) {
      txns.push({
        date: t.voucherDate,
        particulars: `To ${dstName}`,
        vchType: "Stock Transfer",
        voucherId: t.voucherId,
        inwardQty: 0,
        inwardRate: 0,
        inwardValue: 0,
        outwardQty: q,
        outwardRate: rate,
        outwardValue: value,
      });
    }
    if (t.destinationLocationId === locationId) {
      txns.push({
        date: t.voucherDate,
        particulars: `From ${srcName}`,
        vchType: "Stock Transfer",
        voucherId: t.voucherId,
        inwardQty: q,
        inwardRate: rate,
        inwardValue: value,
        outwardQty: 0,
        outwardRate: 0,
        outwardValue: 0,
      });
    }
  }

  // Stock Adjustments
  const rangeAdj = await db
    .select({
      voucherDate: vouchers.voucherDate,
      voucherId: vouchers.id,
      quantity: stockAdjustmentItems.quantity,
      rate: stockAdjustmentItems.rate,
      totalAmount: stockAdjustmentItems.totalAmount,
      adjustmentType: stockAdjustmentVouchers.adjustmentType,
    })
    .from(stockAdjustmentItems)
    .innerJoin(stockAdjustmentVouchers, eq(stockAdjustmentItems.adjustmentId, stockAdjustmentVouchers.id))
    .innerJoin(vouchers, eq(stockAdjustmentVouchers.voucherId, vouchers.id))
    .where(
      and(
        eq(stockAdjustmentItems.stockItemId, stockItemId),
        postedVouchersOf(companyId),
        eq(stockAdjustmentVouchers.locationId, locationId),
        sql`${vouchers.voucherDate}::date >= ${startDate}::date`,
        sql`${vouchers.voucherDate}::date <= ${endDate}::date`
      )
    )
    .orderBy(vouchers.voucherDate);

  for (const a of rangeAdj) {
    readQuantityAndValue(a, txns);
  }
  return { txns };
}

function readQuantityAndValue(
  a: {
    voucherDate: string;
    voucherId: number;
    quantity: string;
    rate: string;
    totalAmount: string;
    adjustmentType: string;
  },
  txns: TxRaw[]
) {
  const rawQty = finite(a.quantity);
  const rawValue = finite(a.totalAmount);
  const qty = Math.abs(rawQty);
  const rate = Math.max(finite(a.rate), 0);
  const value = Math.abs(rawValue);
  const isIn = isStockAdjustmentIn(a.adjustmentType, toMoney(rawQty));
  txns.push({
    date: a.voucherDate,
    particulars: isIn ? "Production" : "Consumption",
    vchType: isIn ? "Production" : "Consumption",
    voucherId: a.voucherId,
    inwardQty: isIn ? qty : 0,
    inwardRate: isIn ? rate : 0,
    inwardValue: isIn ? value : 0,
    outwardQty: isIn ? 0 : qty,
    outwardRate: isIn ? 0 : rate,
    outwardValue: isIn ? 0 : value,
  });
}
