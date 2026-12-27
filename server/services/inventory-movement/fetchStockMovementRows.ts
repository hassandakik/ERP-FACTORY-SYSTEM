// Extracted from server/routes/inventory-movement/_helpers.ts
import { eq, and, isNull, gte, lte, lt } from "drizzle-orm";
import { db } from "../../db";
import { vouchers, salesItems, stockAdjustmentVouchers, stockAdjustmentItems, creditNoteItems } from "@shared/schema";
import { toMoney } from "../../lib/money";

export interface StockMovementTx {
  date: string;
  particulars: string;
  vchType: string;
  voucherId: number | null;
  poId: number | null;
  inwardQty: number;
  inwardRate: number;
  inwardValue: number;
  outwardQty: number;
  outwardRate: number;
  outwardValue: number;
  /** Actual invoice proceeds, including zero-priced sales. Absent for non-sale movements. */
  saleValue?: number;
  /** Signed valuation correction without a quantity movement. */
  costOnlyDelta?: number;
  isPOS: boolean;
  posSellingRate: number;
  posSellingValue: number;
}

export async function fetchStockMovementRows(
  fromDate: string | null,
  toDate: string | null,
  toDateExclusive: boolean,
  companyId: number,
  stockItemId: number,
  locationId: number | null
) {
  const results: StockMovementTx[] = [];

  const dateConds = (dateCol: typeof vouchers.voucherDate) => {
    const parts = [];
    if (fromDate) parts.push(gte(dateCol, fromDate));
    if (toDate) parts.push(toDateExclusive ? lt(dateCol, toDate) : lte(dateCol, toDate));
    return parts;
  };

  // 1. Sales (outward)
  const salesRows = await db
    .select({
      date: vouchers.voucherDate,
      voucherNumber: vouchers.voucherNumber,
      voucherType: vouchers.voucherType,
      voucherId: vouchers.id,
      locationName: vouchers.locationName,
      qty: salesItems.quantity,
      costPrice: salesItems.costPrice,
      totalCost: salesItems.totalCost,
      sellingPrice: salesItems.sellingPrice,
      totalSales: salesItems.totalSales,
    })
    .from(salesItems)
    .innerJoin(vouchers, eq(salesItems.voucherId, vouchers.id))
    .where(
      and(
        eq(vouchers.companyId, companyId),
        isNull(vouchers.deletedAt),
        eq(salesItems.stockItemId, stockItemId),
        ...(locationId !== null ? [eq(vouchers.locationId, locationId)] : []),
        ...dateConds(vouchers.voucherDate)
      )
    );

  for (const r of salesRows) {
    const qtyExact = toMoney(r.qty);
    const valueExact = toMoney(r.totalCost);
    const qty = qtyExact.toNumber();
    const value = valueExact.toNumber();
    const vt = r.voucherType || "Sales";
    results.push({
      date: r.date,
      particulars: r.locationName || "Unassigned",
      vchType: vt,
      voucherId: r.voucherId,
      poId: null,
      inwardQty: 0,
      inwardRate: 0,
      inwardValue: 0,
      outwardQty: qty,
      outwardRate: qty > 0 ? valueExact.dividedBy(qtyExact).toNumber() : 0,
      outwardValue: value,
      isPOS: vt.toLowerCase().includes("pos"),
      posSellingRate: toMoney(r.sellingPrice).toNumber(),
      posSellingValue: toMoney(r.totalSales).toNumber(),
    });
  }

  // 2. Credit Notes (inward = returns)
  const cnRows = await db
    .select({
      date: vouchers.voucherDate,
      voucherNumber: vouchers.voucherNumber,
      voucherType: vouchers.voucherType,
      voucherId: vouchers.id,
      qty: creditNoteItems.quantity,
      totalValue: creditNoteItems.totalValue,
      inventoryCost: creditNoteItems.inventoryCost,
    })
    .from(creditNoteItems)
    .innerJoin(vouchers, eq(creditNoteItems.voucherId, vouchers.id))
    .where(
      and(
        eq(vouchers.companyId, companyId),
        isNull(vouchers.deletedAt),
        eq(creditNoteItems.stockItemId, stockItemId),
        ...(locationId !== null ? [eq(creditNoteItems.locationId, locationId)] : []),
        ...dateConds(vouchers.voucherDate)
      )
    );

  for (const r of cnRows) {
    const qtyExact = toMoney(r.qty);
    const valueExact = toMoney(r.totalValue);
    const qty = qtyExact.toNumber();
    const value = valueExact.toNumber();
    results.push({
      date: r.date,
      particulars: r.voucherNumber,
      vchType: r.voucherType || "Credit Note",
      voucherId: r.voucherId,
      poId: null,
      inwardQty: qty,
      inwardRate: qty > 0 ? valueExact.dividedBy(qtyExact).toNumber() : 0,
      inwardValue: value,
      outwardQty: 0,
      outwardRate: 0,
      outwardValue: 0,
      isPOS: false,
      posSellingRate: 0,
      posSellingValue: 0,
    });
  }

  // 3. Stock Adjustments (positive qty = inward, negative = outward)
  const adjRows = await db
    .select({
      date: vouchers.voucherDate,
      voucherNumber: vouchers.voucherNumber,
      voucherType: vouchers.voucherType,
      voucherId: vouchers.id,
      adjustmentType: stockAdjustmentVouchers.adjustmentType,
      qty: stockAdjustmentItems.quantity,
      rate: stockAdjustmentItems.rate,
    })
    .from(stockAdjustmentItems)
    .innerJoin(stockAdjustmentVouchers, eq(stockAdjustmentItems.adjustmentId, stockAdjustmentVouchers.id))
    .innerJoin(vouchers, eq(stockAdjustmentVouchers.voucherId, vouchers.id))
    .where(
      and(
        eq(vouchers.companyId, companyId),
        isNull(vouchers.deletedAt),
        eq(stockAdjustmentItems.stockItemId, stockItemId),
        ...(locationId !== null ? [eq(stockAdjustmentVouchers.locationId, locationId)] : []),
        ...dateConds(vouchers.voucherDate)
      )
    );

  adjRows.forEach((r) => {
    const qtyExact = toMoney(r.qty);
    const rateExact = toMoney(r.rate);
    const qty = qtyExact.toNumber();
    const rate = rateExact.toNumber();
    if (qty > 0) {
      results.push({
        date: r.date,
        particulars: r.voucherNumber,
        vchType: r.voucherType || r.adjustmentType || "Production",
        voucherId: r.voucherId,
        poId: null,
        inwardQty: qty,
        inwardRate: rate,
        inwardValue: qtyExact.times(rateExact).toNumber(),
        outwardQty: 0,
        outwardRate: 0,
        outwardValue: 0,
        isPOS: false,
        posSellingRate: 0,
        posSellingValue: 0,
      });
    } else if (qty < 0) {
      const absQty = qtyExact.abs().toNumber();
      results.push({
        date: r.date,
        particulars: r.voucherNumber,
        vchType: r.voucherType || r.adjustmentType || "Consumption",
        voucherId: r.voucherId,
        poId: null,
        inwardQty: 0,
        inwardRate: 0,
        inwardValue: 0,
        outwardQty: absQty,
        outwardRate: rate,
        outwardValue: qtyExact.abs().times(rateExact).toNumber(),
        isPOS: false,
        posSellingRate: 0,
        posSellingValue: 0,
      });
    }
  });
  return { results, dateConds };
}
