// Extracted from ./transactions.ts
import { eq, and, isNull, sql } from "drizzle-orm";
import { db } from "../../db";
import {
  containers,
  containerOffloads,
  purchaseOrders,
  poLineItems,
  vouchers,
  salesItems,
  creditNoteItems,
} from "@shared/schema";
import type { handleGetLocationsLocationIdStockItemsStockItemIdTransactStep1 } from "./handleGetLocationsLocationIdStockItemsStockItemIdTransactStep1";
import type { handleGetLocationsLocationIdStockItemsStockItemIdTransactStep2 } from "./handleGetLocationsLocationIdStockItemsStockItemIdTransactStep2";
import { finite } from "./handleGetLocationsLocationIdStockItemsStockItemIdTransactStep2";

export async function handleGetLocationsLocationIdStockItemsStockItemIdTransactStep3({
  stockItemId,
  companyId,
  locationId,
  startDate,
  endDate,
  txns,
}: Pick<
  Extract<Awaited<ReturnType<typeof handleGetLocationsLocationIdStockItemsStockItemIdTransactStep1>>, { done: false }>,
  "stockItemId" | "companyId" | "locationId" | "startDate" | "endDate"
> &
  Pick<Awaited<ReturnType<typeof handleGetLocationsLocationIdStockItemsStockItemIdTransactStep2>>, "txns">) {
  // Sales
  const rangeSales = await db
    .select({
      voucherDate: vouchers.voucherDate,
      voucherId: vouchers.id,
      quantity: salesItems.quantity,
      sellingPrice: salesItems.sellingPrice,
      totalSales: salesItems.totalSales,
      costPrice: salesItems.costPrice,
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
        eq(vouchers.locationId, locationId),
        sql`${vouchers.voucherDate}::date >= ${startDate}::date`,
        sql`${vouchers.voucherDate}::date <= ${endDate}::date`
      )
    )
    .orderBy(vouchers.voucherDate);

  for (const s of rangeSales) {
    txns.push({
      date: s.voucherDate,
      particulars: "Cash",
      vchType: "POS",
      voucherId: s.voucherId,
      inwardQty: 0,
      inwardRate: 0,
      inwardValue: 0,
      outwardQty: Math.abs(finite(s.quantity)),
      outwardRate: Math.max(finite(s.costPrice), 0),
      outwardValue: Math.max(finite(s.totalCost), 0),
      isPOS: true,
      posSellingRate: Math.max(finite(s.sellingPrice), 0),
      posSellingValue: Math.max(finite(s.totalSales), 0),
    });
  }

  // Credit / Debit Notes
  const rangeNotes = await db
    .select({
      voucherDate: vouchers.voucherDate,
      voucherId: vouchers.id,
      voucherNumber: vouchers.voucherNumber,
      noteType: vouchers.voucherType,
      quantity: creditNoteItems.quantity,
      inventoryCost: creditNoteItems.inventoryCost,
    })
    .from(creditNoteItems)
    .innerJoin(vouchers, eq(creditNoteItems.voucherId, vouchers.id))
    .where(
      and(
        eq(creditNoteItems.stockItemId, stockItemId),
        eq(creditNoteItems.locationId, locationId),
        eq(vouchers.companyId, companyId),
        isNull(vouchers.deletedAt),
        sql`${vouchers.voucherDate}::date >= ${startDate}::date`,
        sql`${vouchers.voucherDate}::date <= ${endDate}::date`
      )
    )
    .orderBy(vouchers.voucherDate);

  for (const n of rangeNotes) {
    const qty = Math.abs(finite(n.quantity));
    const rate = Math.max(finite(n.inventoryCost), 0);
    const value = qty * rate;
    const isCredit = n.noteType === "Credit Note";
    txns.push({
      date: n.voucherDate,
      particulars: n.voucherNumber || n.noteType || "Credit/Debit Note",
      vchType: isCredit ? "Credit Note" : "Debit Note",
      voucherId: n.voucherId,
      inwardQty: isCredit ? qty : 0,
      inwardRate: isCredit ? rate : 0,
      inwardValue: isCredit ? value : 0,
      outwardQty: isCredit ? 0 : qty,
      outwardRate: isCredit ? 0 : rate,
      outwardValue: isCredit ? 0 : value,
    });
  }

  // Container Offloads
  const rangeOffloads = await db
    .select({
      offloadedAt: containerOffloads.offloadedAt,
      poId: purchaseOrders.id,
      containerCode: containers.containerNumber,
      poNumber: purchaseOrders.poNumber,
      quantity: poLineItems.quantity,
      rate: poLineItems.rate,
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
        sql`${containerOffloads.offloadedAt}::date >= ${startDate}::date`,
        sql`${containerOffloads.offloadedAt}::date <= ${endDate}::date`
      )
    )
    .orderBy(containerOffloads.offloadedAt);

  for (const o of rangeOffloads) {
    const qty = Math.abs(finite(o.quantity));
    const baseValue = Math.max(finite(o.lineTotal), 0);
    const additionalCost = Math.max(finite(o.additionalCostPerBale), 0) * qty;
    const landedValue = baseValue + additionalCost;
    const dateStr =
      o.offloadedAt instanceof Date ? o.offloadedAt.toISOString().split("T")[0] : String(o.offloadedAt).split("T")[0];
    txns.push({
      date: dateStr,
      particulars: `Container: ${o.containerCode} / PO: ${o.poNumber}`,
      vchType: "PO Offload",
      voucherId: 0,
      poId: o.poId,
      inwardQty: qty,
      inwardRate: qty > 0 ? landedValue / qty : 0,
      inwardValue: landedValue,
      outwardQty: 0,
      outwardRate: 0,
      outwardValue: 0,
    });
  }
}
