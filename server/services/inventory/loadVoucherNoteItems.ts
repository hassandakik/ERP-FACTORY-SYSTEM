import { and, asc, eq } from "drizzle-orm";
import { creditNoteItems, locations, stockItems, vouchers } from "@shared/schema";
import type { VoucherNoteItem } from "@shared/voucherNoteItems";
import { db } from "../../db";

/** Both callers verify the voucher and its owner first. Never load current costs for a historical return. */
export async function loadVoucherNoteItems(companyId: number, voucherId: number): Promise<VoucherNoteItem[]> {
  return db
    .select({
      id: creditNoteItems.id,
      stockItemId: creditNoteItems.stockItemId,
      quantity: creditNoteItems.quantity,
      stockItemName: stockItems.name,
      stockItemCode: stockItems.code,
      uom: stockItems.uom,
      locationName: locations.name,
    })
    .from(creditNoteItems)
    .innerJoin(vouchers, eq(vouchers.id, creditNoteItems.voucherId))
    .leftJoin(stockItems, and(eq(stockItems.id, creditNoteItems.stockItemId), eq(stockItems.companyId, companyId)))
    .leftJoin(locations, and(eq(locations.id, creditNoteItems.locationId), eq(locations.companyId, companyId)))
    .where(and(eq(creditNoteItems.voucherId, voucherId), eq(vouchers.companyId, companyId)))
    .orderBy(asc(creditNoteItems.id));
}
