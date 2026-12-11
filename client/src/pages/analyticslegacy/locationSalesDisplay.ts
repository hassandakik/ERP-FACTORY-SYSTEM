import Decimal from "decimal.js";
import { formatPostedSalesTotal, isPosLocalCurrency, type PostedSaleDisplay, type SaleDisplayCurrency } from "@/lib/postedSalesDisplay";
import type { LocationSales } from "./types";

/** Keep the existing USD sales measure. Replace only the USD portion already
 * represented by a verified native amount when the user selects ZMW/CFA. */
export function formatLocationSalesTotal(rows: readonly LocationSales[], currency: SaleDisplayCurrency): string {
  const base = rows.reduce((sum, row) => sum.plus(row.totalSales), new Decimal(0));
  if (!isPosLocalCurrency(currency.selectedCurrency)) return currency.formatAmount(base.toNumber());
  const target = currency.selectedCurrency;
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
