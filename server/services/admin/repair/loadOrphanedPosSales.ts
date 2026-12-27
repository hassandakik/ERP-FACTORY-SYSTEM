import { db } from "../../../db";
import { vouchers, locations, voucherEntries, salesItems } from "@shared/schema";
import { eq, and, isNull, isNotNull, or } from "drizzle-orm";
import { plusMoney } from "../../../lib/money";

export async function loadOrphanedPosSales(companyId: number) {
  const orphanedVouchers = await db
    .select({
      id: vouchers.id,
      voucherNumber: vouchers.voucherNumber,
      voucherType: vouchers.voucherType,
      voucherDate: vouchers.voucherDate,
      locationId: vouchers.locationId,
      notes: vouchers.description,
    })
    .from(vouchers)
    .leftJoin(locations, eq(vouchers.locationId, locations.id))
    .where(
      and(
        eq(vouchers.companyId, companyId),
        isNull(vouchers.deletedAt),
        isNotNull(vouchers.locationId),
        or(
          isNull(locations.id), // Location doesn't exist
          isNotNull(locations.deletedAt) // Location is soft-deleted
        )
      )
    );

  // Get entry totals for each orphaned voucher
  const vouchersWithTotals = await Promise.all(
    orphanedVouchers.map(async (v) => {
      const entries = await db
        .select({
          debitAmount: voucherEntries.debitAmount,
          creditAmount: voucherEntries.creditAmount,
        })
        .from(voucherEntries)
        .where(eq(voucherEntries.voucherId, v.id));

      const totalDebit = entries.reduce((sum, e) => plusMoney(sum, e.debitAmount), 0);
      const totalCredit = entries.reduce((sum, e) => plusMoney(sum, e.creditAmount), 0);

      // Check if it has sales items
      const saleItems = await db
        .select({ id: salesItems.id, quantity: salesItems.quantity, totalCost: salesItems.totalCost })
        .from(salesItems)
        .where(eq(salesItems.voucherId, v.id));

      return {
        ...v,
        totalDebit,
        totalCredit,
        salesItemCount: saleItems.length,
        salesItemsTotalCost: saleItems.reduce((sum, s) => plusMoney(sum, s.totalCost), 0),
      };
    })
  );

  const totalImpact = vouchersWithTotals.reduce((sum, v) => sum + Math.abs(v.totalDebit - v.totalCredit), 0);
  return {
    count: vouchersWithTotals.length,
    totalImpact,
    vouchers: vouchersWithTotals,
    explanation:
      "These vouchers have a locationId that points to a deleted or non-existent location. They are orphaned and can be safely deleted.",
  };
}
