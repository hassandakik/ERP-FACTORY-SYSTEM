import { inArray } from "drizzle-orm";
import { salesItems } from "@shared/schema";
import { db } from "../../../db";
import { groupBy } from "../../../lib/groupBy";
import { sumMoney, toMoney, type MoneyInput } from "../../../lib/money";

type SaleTotalVoucher = { id: number; sourceModule: string | null; totalAmount: MoneyInput };

/** A closed-period POS correction's header total is unsigned; its signed
 * amount is the sum of its sale lines. Every other sale uses its header. */
export function signedSaleTotal(voucher: SaleTotalVoucher, items: readonly { totalSales: MoneyInput }[] | undefined) {
  return voucher.sourceModule === "ERP_POS_CORRECTION"
    ? sumMoney((items ?? []).map((item) => item.totalSales))
    : toMoney(voucher.totalAmount);
}

/** A negative sale reverses the payment side. */
export function salePaymentSideAmount<T>(
  voucher: SaleTotalVoucher,
  items: readonly { totalSales: MoneyInput }[] | undefined,
  entry: { creditAmount: T; debitAmount: T }
): T {
  return signedSaleTotal(voucher, items).lt(0) ? entry.creditAmount : entry.debitAmount;
}

/** The signed amount of each sale voucher, in the order given, reading the lines of correction vouchers. */
export async function signedSaleVoucherAmounts(salesVouchers: readonly SaleTotalVoucher[]) {
  const correctionIds = salesVouchers.filter((v) => v.sourceModule === "ERP_POS_CORRECTION").map((v) => v.id);
  const lines = correctionIds.length
    ? await db
        .select({ voucherId: salesItems.voucherId, totalSales: salesItems.totalSales })
        .from(salesItems)
        .where(inArray(salesItems.voucherId, correctionIds))
    : [];
  const linesByVoucher = groupBy(lines, (line) => line.voucherId);
  return salesVouchers.map((voucher) =>
    voucher.sourceModule === "ERP_POS_CORRECTION"
      ? signedSaleTotal(voucher, linesByVoucher.get(voucher.id)).toFixed(2)
      : voucher.totalAmount
  );
}
