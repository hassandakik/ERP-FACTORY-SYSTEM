import { and, eq, sql, type SQL } from "drizzle-orm";
import { salesItems, vouchers } from "@shared/schema";
import { db } from "../../db";
import { toMoney } from "../../lib/money";
import { withPosZmwNativeTotals } from "./posVoucherNativeTotals";

type LocalCurrency = "ZMW" | "CFA";
export type LocationNativeSales = Partial<Record<LocalCurrency, { amount: string; usdCovered: string }>>;
export type LocationDisplaySales = {
  nativeSales: LocationNativeSales;
  usdSales: Record<LocalCurrency, Record<string, number>>;
  unresolvedLocalSales: Partial<Record<LocalCurrency, number>>;
};

export function addLocationUsdSales(group: LocationDisplaySales, value: string, covered?: LocalCurrency) {
  const amount = toMoney(value).toString();
  for (const target of ["ZMW", "CFA"] as const) {
    if (target !== covered) group.usdSales[target][amount] = (group.usdSales[target][amount] ?? 0) + 1;
  }
}

export function emptyLocationDisplaySales(): LocationDisplaySales {
  return { nativeSales: {}, usdSales: { ZMW: {}, CFA: {} }, unresolvedLocalSales: {} };
}

function resolveNativeSaleAmount(row: {
  exchangeRate: string | number | null;
  nativeZmwTotal?: string;
  totalAmount: string | number | null;
}) {
  const rate = Number(row.exchangeRate);
  const recorded = row.nativeZmwTotal;
  if (recorded != null && recorded !== "" && Number.isFinite(Number(recorded))) return toMoney(recorded);
  return Number.isFinite(rate) && rate > 0 ? toMoney(row.totalAmount).times(rate) : null;
}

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
    .where(and(...conditions))
    .groupBy(
      vouchers.id,
      vouchers.voucherType,
      vouchers.currency,
      vouchers.exchangeRate,
      vouchers.totalAmount,
      vouchers.locationId,
      vouchers.isCreditSale
    );

  const totals = new Map<number, LocationDisplaySales>();
  for (const row of await withPosZmwNativeTotals(rows)) {
    const id = row.isCreditSale ? -1 : row.locationId;
    if (id == null || id === 0) continue;
    const group = totals.get(id) ?? emptyLocationDisplaySales();
    totals.set(id, group);
    accumulateLocationSale(group, row);
  }
  return totals;
}

type LocationSaleEvidence = Parameters<typeof resolveNativeSaleAmount>[0] & {
  currency: string | null;
  lineUsdTotal: string;
};

function accumulateLocationSale(group: LocationDisplaySales, row: LocationSaleEvidence) {
  if (row.currency !== "ZMW" && row.currency !== "CFA") {
    addLocationUsdSales(group, row.lineUsdTotal);
    return;
  }
  const native = resolveNativeSaleAmount(row);
  if (native == null) {
    group.unresolvedLocalSales[row.currency] = (group.unresolvedLocalSales[row.currency] ?? 0) + 1;
    addLocationUsdSales(group, row.lineUsdTotal, row.currency);
    return;
  }
  addLocationUsdSales(group, row.lineUsdTotal, row.currency);
  const previous = group.nativeSales[row.currency];
  // Sum the same displayed precision as the individual POS rows.
  group.nativeSales[row.currency] = {
    amount: toMoney(previous?.amount)
      .plus(native.toDecimalPlaces(row.currency === "CFA" ? 0 : 2))
      .toString(),
    usdCovered: toMoney(previous?.usdCovered).plus(row.lineUsdTotal).toString(),
  };
}
