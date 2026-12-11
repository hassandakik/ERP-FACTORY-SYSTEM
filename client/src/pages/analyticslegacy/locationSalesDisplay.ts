import Decimal from "decimal.js";
import { formatPostedSalesTotal, isPosLocalCurrency, resolveSaleDisplayAmount, type PostedSaleDisplay, type SaleDisplayCurrency } from "@/lib/postedSalesDisplay";
import type { LocationSales } from "./types";
import { formatMoneyDisplay } from "@/lib/moneyDisplay";

/** Keep the existing USD sales measure. Replace only the USD portion already
 * represented by a verified native amount when the user selects ZMW/CFA. */
export function formatLocationSalesTotal(rows: readonly LocationSales[], currency: SaleDisplayCurrency): string {
  const base = rows.reduce((sum, row) => sum.plus(row.totalSales), new Decimal(0));
  if (!isPosLocalCurrency(currency.selectedCurrency)) return currency.formatAmount(base.toNumber());
  const target = currency.selectedCurrency;
  if (rows.some((row) => (row.unresolvedLocalSales?.[target] ?? 0) > 0)) return "—";
  if (rows.length > 0 && rows.every((row) => row.usdSales?.[target] != null)) {
    const places = target === "CFA" ? 0 : 2;
    let total = new Decimal(0);
    for (const row of rows) {
      const local = row.nativeSales?.[target];
      if (local) total = total.plus(local.amount);
      const uncovered = row.usdSales![target];
      const coveredUsd = Object.entries(uncovered).reduce(
        (sum, [amount, count]) => sum.plus(new Decimal(amount).times(count)), new Decimal(local?.usdCovered ?? 0)
      );
      // The independently read rollup and its evidence must reconcile to the cent.
      if (!coveredUsd.toDecimalPlaces(2).eq(new Decimal(row.totalSales).toDecimalPlaces(2))) return "—";
      for (const [amount, count] of Object.entries(uncovered)) {
        const projected = resolveSaleDisplayAmount({ currency: "USD", totalAmount: amount }, currency);
        if (projected == null) {
          return rows.some((r) => r.nativeSales?.[target]) ? "—" : currency.formatAmount(base.toNumber());
        }
        total = total.plus(new Decimal(projected).toDecimalPlaces(places, Decimal.ROUND_HALF_UP).times(count));
      }
    }
    return formatMoneyDisplay(total.toFixed(places), { currency: target });
  }
  // Older cached responses lack transaction-level rounding evidence.
  if (!rows.some((row) => row.nativeSales?.[target])) return currency.formatAmount(base.toNumber());
  const sales: PostedSaleDisplay[] = [];
  for (const row of rows) {
    const local = row.nativeSales?.[target];
    if (!local) {
      sales.push({ totalAmount: row.totalSales, currency: "USD" });
      continue;
    }
    sales.push({ currency: target, totalAmount: local.usdCovered, nativeZmwTotal: local.amount });
    const residual = new Decimal(row.totalSales).minus(local.usdCovered);
    if (!residual.isZero()) sales.push({ currency: "USD", totalAmount: residual.toString() });
  }
  return formatPostedSalesTotal(sales, currency);
}
