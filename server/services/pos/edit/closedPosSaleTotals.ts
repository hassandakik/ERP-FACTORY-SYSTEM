import { eq } from "drizzle-orm";
import { salesItems } from "@shared/schema";
import { db } from "../../../db";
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

/** The signed amount of each sale voucher, reading the lines of correction vouchers. */
export function signedSaleVoucherAmounts(salesVouchers: readonly SaleTotalVoucher[]) {
  return Promise.all(
    salesVouchers.map(async (voucher) => {
      if (voucher.sourceModule !== "ERP_POS_CORRECTION") return voucher.totalAmount;
      const rows = await db
        .select({ total: salesItems.totalSales })
        .from(salesItems)
        .where(eq(salesItems.voucherId, voucher.id));
      return sumMoney(rows.map((r) => r.total)).toFixed(2);
    })
  );
}
