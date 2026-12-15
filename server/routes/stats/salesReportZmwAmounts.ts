import Decimal from "decimal.js";
import { inArray } from "drizzle-orm";
import { salesItems } from "@shared/schema";
import { resolvePostedZmwUnitPrices } from "@shared/posZmwMoney";
import { db } from "../../db";
import { withPosZmwNativeTotals } from "../../services/pos/posVoucherNativeTotals";
import { defined } from "@shared/defined";

type SaleRow = {
  id: number;
  voucherId: number;
  voucherCurrency: string;
  voucherExchangeRate: string | null;
};

/** The locked exchange rate of a ZMW sale when it is a positive finite number, otherwise null. */
function zmwVoucherRate(row: SaleRow): string | null {
  const rawRate = row.voucherExchangeRate;
  const rate = Number(rawRate);
  return row.voucherCurrency === "ZMW" && rawRate != null && Number.isFinite(rate) && rate > 0 ? rawRate : null;
}

/** Resolve complete vouchers before returning filtered lines; a partial voucher
 * cannot be checked against its original posted native payment. No ledger writes. */
export async function attachSalesReportZmwAmounts<T extends SaleRow>(rows: T[]) {
  const vouchers = new Map<number, { id: number; currency: string; voucherType: string; rate: string }>();
  for (const row of rows) {
    const rawRate = zmwVoucherRate(row);
    if (rawRate !== null) {
      vouchers.set(row.voucherId, { id: row.voucherId, currency: "ZMW", voucherType: "Sales", rate: rawRate });
    }
  }
  if (!vouchers.size) return rows;
  const native = new Map<
    number,
    { nativeZmwUnitPrice: string; nativeZmwLineTotal: string; nativeZmwVerified: boolean }
  >();
  const ids = [...vouchers.keys()];
  for (let offset = 0; offset < ids.length; offset += 200) {
    const batch = ids.slice(offset, offset + 200);
    const posted = await withPosZmwNativeTotals(batch.map((id) => defined(vouchers.get(id), "ZMW sales voucher")));
    const lines = await db
      .select({
        id: salesItems.id,
        voucherId: salesItems.voucherId,
        quantity: salesItems.quantity,
        sellingPrice: salesItems.sellingPrice,
      })
      .from(salesItems)
      .where(inArray(salesItems.voucherId, batch));
    const grouped = new Map<number, typeof lines>();
    for (const line of lines) {
      const group = grouped.get(line.voucherId) ?? [];
      group.push(line);
      grouped.set(line.voucherId, group);
    }
    for (const voucher of posted) {
      const group = grouped.get(voucher.id) ?? [];
      if (!group.length) continue;
      try {
        const prices = resolvePostedZmwUnitPrices(group, voucher.rate, voucher.nativeZmwTotal);
        const totals = group.map((line, i) =>
          new Decimal(line.quantity).times(prices[i]).toDecimalPlaces(2, Decimal.ROUND_HALF_UP)
        );
        const sum = totals.reduce((acc, total) => acc.plus(total), new Decimal(0));
        const verified = voucher.nativeZmwTotal != null && sum.eq(voucher.nativeZmwTotal);
        group.forEach((line, i) =>
          native.set(line.id, {
            nativeZmwUnitPrice: prices[i].toFixed(2),
            nativeZmwLineTotal: totals[i].toFixed(2),
            nativeZmwVerified: verified,
          })
        );
      } catch {
        // Invalid legacy lines retain their base values and locked rate.
      }
    }
  }
  return rows.map((row) => ({ ...row, ...native.get(row.id) }));
}
