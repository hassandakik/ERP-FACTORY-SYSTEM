/**
 * Shared state and helpers for the inventoryMovementRoutes routes.
 *
 * Extracted verbatim from the former single-file inventoryMovementRoutes.ts.
 */
import { eq, and, or, isNull, isNotNull } from "drizzle-orm";
import { db } from "../../db";
import {
  purchaseOrders,
  poLineItems,
  vouchers,
  stockTransferVouchers,
  stockTransferItems,
  containers,
} from "@shared/schema";
import { toMoney } from "../../lib/money";
import { fetchStockMovementRows, type StockMovementTx } from "./fetchStockMovementRows";
export type { StockMovementTx } from "./fetchStockMovementRows";

/**
 * Inventory movement, reconciliation & import routes.
 *
 * Monthly stock-movement summary + drill-down, inventory reconciliation, the
 * per-location "vouchers today" feed, and the cost-price / inventory import
 * endpoints. Extracted from inventoryRoutes.ts as a sub-registrar; the
 * movement-only MONTH_NAMES_INV constant and the dayBefore / fetchStockMovements
 * closures move with it. Behaviour is unchanged.
 */

/**
 * Month labels and the shared stock-movement query used by the movement,
 * drill and reconcile endpoints.
 *
 * Declared at module scope so those handlers can live in separate modules;
 * they previously relied on closing over the register function's body.
 */
export const MONTH_NAMES_INV = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
];

// Returns the calendar day immediately before the given YYYY-MM-DD date string.
export function dayBefore(dateStr: string): string {
  const d = new Date(dateStr + "T00:00:00.000Z");
  d.setUTCDate(d.getUTCDate() - 1);
  return d.toISOString().slice(0, 10);
}

export async function fetchStockMovements(
  companyId: number,
  stockItemId: number,
  locationId: number | null,
  fromDate: string | null,
  toDate: string | null,
  toDateExclusive = false
): Promise<StockMovementTx[]> {
  const stockMovementRowsResult = await fetchStockMovementRows(
    fromDate,
    toDate,
    toDateExclusive,
    companyId,
    stockItemId,
    locationId
  );
  const { results, dateConds } = stockMovementRowsResult;

  // 4. Stock Transfers (only when a specific location is requested)
  if (locationId !== null) {
    const tfRows = await db
      .select({
        date: vouchers.voucherDate,
        voucherNumber: vouchers.voucherNumber,
        voucherType: vouchers.voucherType,
        voucherId: vouchers.id,
        sourceLocId: stockTransferItems.sourceLocationId,
        destLocId: stockTransferVouchers.destinationLocationId,
        qty: stockTransferItems.quantity,
        rate: stockTransferItems.rate,
        totalAmount: stockTransferItems.totalAmount,
      })
      .from(stockTransferItems)
      .innerJoin(stockTransferVouchers, eq(stockTransferItems.transferId, stockTransferVouchers.id))
      .innerJoin(vouchers, eq(stockTransferVouchers.voucherId, vouchers.id))
      .where(
        and(
          eq(vouchers.companyId, companyId),
          isNull(vouchers.deletedAt),
          eq(stockTransferItems.stockItemId, stockItemId),
          or(
            eq(stockTransferItems.sourceLocationId, locationId),
            eq(stockTransferVouchers.destinationLocationId, locationId)
          ),
          ...dateConds(vouchers.voucherDate)
        )
      );

    for (const r of tfRows) {
      const qty = toMoney(r.qty).toNumber();
      const rate = toMoney(r.rate).toNumber();
      const amount = toMoney(r.totalAmount).toNumber();
      if (r.sourceLocId === locationId) {
        results.push({
          date: r.date,
          particulars: r.voucherNumber,
          vchType: "Stock Transfer Out",
          voucherId: r.voucherId,
          poId: null,
          inwardQty: 0,
          inwardRate: 0,
          inwardValue: 0,
          outwardQty: qty,
          outwardRate: rate,
          outwardValue: amount,
          isPOS: false,
          posSellingRate: 0,
          posSellingValue: 0,
        });
      } else {
        results.push({
          date: r.date,
          particulars: r.voucherNumber,
          vchType: "Stock Transfer In",
          voucherId: r.voucherId,
          poId: null,
          inwardQty: qty,
          inwardRate: rate,
          inwardValue: amount,
          outwardQty: 0,
          outwardRate: 0,
          outwardValue: 0,
          isPOS: false,
          posSellingRate: 0,
          posSellingValue: 0,
        });
      }
    }
  }

  // 5. PO Line Items (inward = container imports)
  const poRows = await db
    .select({
      date: vouchers.voucherDate,
      voucherNumber: vouchers.voucherNumber,
      voucherType: vouchers.voucherType,
      voucherId: vouchers.id,
      poId: purchaseOrders.id,
      containerNumber: containers.containerNumber,
      qty: poLineItems.quantity,
      rate: poLineItems.rate,
      lineTotal: poLineItems.lineTotal,
    })
    .from(poLineItems)
    .innerJoin(purchaseOrders, eq(poLineItems.poId, purchaseOrders.id))
    .innerJoin(vouchers, eq(purchaseOrders.voucherId, vouchers.id))
    .leftJoin(containers, eq(purchaseOrders.containerId, containers.id))
    .where(
      and(
        eq(purchaseOrders.companyId, companyId),
        isNull(vouchers.deletedAt),
        isNotNull(purchaseOrders.voucherId),
        eq(poLineItems.stockItemId, stockItemId),
        ...(locationId !== null ? [eq(vouchers.locationId, locationId)] : []),
        ...dateConds(vouchers.voucherDate)
      )
    );

  for (const r of poRows) {
    const qty = toMoney(r.qty).toNumber();
    const rate = toMoney(r.rate).toNumber();
    const lineTotal = toMoney(r.lineTotal).toNumber();
    results.push({
      date: r.date,
      particulars: r.containerNumber || r.voucherNumber,
      vchType: r.voucherType || "Purchase Import",
      voucherId: r.voucherId,
      poId: r.poId,
      inwardQty: qty,
      inwardRate: rate,
      inwardValue: lineTotal,
      outwardQty: 0,
      outwardRate: 0,
      outwardValue: 0,
      isPOS: false,
      posSellingRate: 0,
      posSellingValue: 0,
    });
  }

  return results;
}
