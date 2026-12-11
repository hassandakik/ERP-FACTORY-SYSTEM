import { and, eq, inArray, sql, type SQL } from "drizzle-orm";
import { salesItems, vouchers } from "@shared/schema";
import { db } from "../db";
import { toMoney } from "../lib/money";
import { withPosZmwNativeTotals } from "../services/pos/posVoucherNativeTotals";

type LocalCurrency = "ZMW" | "CFA";
export type LocationNativeSales = Partial<Record<LocalCurrency, { amount: string; usdCovered: string }>>;

/** Match the existing location summary's item and credit-sale scope. The
 * summary's USD measure is left intact; this adds only the posted local
 * amount and the corresponding USD line revenue to avoid double conversion. */
export async function loadFinancialSalesLocationNativeTotals(conditions: SQL[]) {
  const rows = await db
    .select({
      id: vouchers.id,
      voucherType: vouchers.voucherType,
      currency: vouchers.currency,
      exchangeRate: vouchers.exchangeRate,
      totalAmount: vouchers.totalAmount,
      locationId: vouchers.locationId,
      isCreditSale: vouchers.isCreditSale,
      lineUsdTotal: sql<string>`COALESCE(SUM(${salesItems.totalSales}), 0)`,
    })
    .from(salesItems)
    .innerJoin(vouchers, eq(salesItems.voucherId, vouchers.id))
    .where(and(...conditions, inArray(vouchers.currency, ["ZMW", "CFA"])))
    .groupBy(vouchers.id, vouchers.voucherType, vouchers.currency, vouchers.exchangeRate,
      vouchers.totalAmount, vouchers.locationId, vouchers.isCreditSale);

  const totals = new Map<number, LocationNativeSales>();
  for (const row of await withPosZmwNativeTotals(rows)) {
    if (row.currency !== "ZMW" && row.currency !== "CFA") continue;
    const id = row.isCreditSale ? -1 : row.locationId;
    if (id == null || id === 0) continue;
    const rate = Number(row.exchangeRate);
    const recorded = row.nativeZmwTotal;
    const native = recorded != null && recorded !== "" && Number.isFinite(Number(recorded))
      ? toMoney(recorded)
      : Number.isFinite(rate) && rate > 0
        ? toMoney(row.totalAmount).times(rate)
        : null;
    if (native == null) continue;
    const group = totals.get(id) ?? {};
    const previous = group[row.currency];
    // Sum the same displayed precision as the individual POS rows.
    group[row.currency] = {
      amount: toMoney(previous?.amount).plus(native.toDecimalPlaces(row.currency === "CFA" ? 0 : 2)).toString(),
      usdCovered: toMoney(previous?.usdCovered).plus(row.lineUsdTotal).toString(),
    };
    totals.set(id, group);
  }
  return totals;
}
