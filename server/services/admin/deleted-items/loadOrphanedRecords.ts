import { db } from "../../../db";
import { vouchers, locations, voucherEntries } from "@shared/schema";
import { eq, and, sql, or, isNotNull, isNull } from "drizzle-orm";

export async function loadOrphanedRecords(companyId: number) {
  const orphanedVouchers = await db
    .select({
      id: vouchers.id,
      voucherNumber: vouchers.voucherNumber,
      voucherType: vouchers.voucherType,
      voucherDate: vouchers.voucherDate,
      locationId: vouchers.locationId,
      locationName: vouchers.locationName,
      totalAmount: vouchers.totalAmount,
      description: vouchers.description,
      createdAt: vouchers.createdAt,
    })
    .from(vouchers)
    .leftJoin(locations, eq(vouchers.locationId, locations.id))
    .where(
      and(
        eq(vouchers.companyId, companyId),
        sql`${vouchers.locationId} IS NOT NULL`,
        or(sql`${locations.id} IS NULL`, isNotNull(locations.deletedAt))
      )
    )
    .orderBy(sql`${vouchers.createdAt} DESC`);

  // Find unbalanced vouchers (debits != credits)
  const unbalancedVouchers = await db
    .select({
      id: vouchers.id,
      voucherNumber: vouchers.voucherNumber,
      voucherType: vouchers.voucherType,
      voucherDate: vouchers.voucherDate,
      locationId: vouchers.locationId,
      locationName: vouchers.locationName,
      totalAmount: vouchers.totalAmount,
      description: vouchers.description,
      createdAt: vouchers.createdAt,
      totalDebits: sql<string>`COALESCE(SUM(${voucherEntries.debitAmount}::numeric), 0)::text`,
      totalCredits: sql<string>`COALESCE(SUM(${voucherEntries.creditAmount}::numeric), 0)::text`,
      imbalance: sql<string>`(COALESCE(SUM(${voucherEntries.debitAmount}::numeric), 0) - COALESCE(SUM(${voucherEntries.creditAmount}::numeric), 0))::text`,
    })
    .from(vouchers)
    .leftJoin(voucherEntries, eq(vouchers.id, voucherEntries.voucherId))
    .where(and(eq(vouchers.companyId, companyId), isNull(vouchers.deletedAt), eq(vouchers.optional, false)))
    .groupBy(vouchers.id)
    .having(
      sql`ABS(COALESCE(SUM(${voucherEntries.debitAmount}::numeric), 0) - COALESCE(SUM(${voucherEntries.creditAmount}::numeric), 0)) > 0.01`
    )
    .orderBy(sql`${vouchers.createdAt} DESC`);
  return {
    orphanedVouchers,
    unbalancedVouchers,
  };
}
