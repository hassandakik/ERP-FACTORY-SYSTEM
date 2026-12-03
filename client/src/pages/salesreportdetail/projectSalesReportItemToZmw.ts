import Decimal from "decimal.js";
import type { SalesReportItem } from "./types";

const money = (value: Decimal.Value) => new Decimal(value).toDecimalPlaces(2, Decimal.ROUND_HALF_UP);

/** Project each line before grouping. Native sales use the original posted unit
 * price and total, and the locked rate for USD-based costs and price comparison.
 * Other currencies use the current display rate as before. Never mutate USD data. */
export function projectSalesReportItemToZmw(item: SalesReportItem, currentRate: number): SalesReportItem {
  const lockedRate = Number(item.voucherExchangeRate);
  const isZmw = item.voucherCurrency === "ZMW" && Number.isFinite(lockedRate) && lockedRate > 0;
  const rate = isZmw ? lockedRate : currentRate;
  const qty = new Decimal(item.quantity);
  const nativeUnit = isZmw && item.nativeZmwUnitPrice != null ? money(item.nativeZmwUnitPrice) : null;
  const actual = nativeUnit ?? money(new Decimal(item.actualSellingPrice).times(rate));
  const sales = isZmw && item.nativeZmwLineTotal != null
    ? money(item.nativeZmwLineTotal)
    : money(new Decimal(item.totalSales).times(rate));
  const cost = money(new Decimal(item.totalCost).times(rate));
  const configuredUnit = money(new Decimal(item.configuredSellingPrice).times(rate));
  const configured = money(configuredUnit.times(qty));
  const costProfit = sales.minus(cost);
  const configuredProfit = sales.minus(configured);
  return {
    ...item,
    actualSellingPrice: actual.toFixed(2),
    configuredSellingPrice: configuredUnit.toFixed(2),
    costPrice: (qty.gt(0) ? money(cost.div(qty)) : money(new Decimal(item.costPrice).times(rate))).toFixed(2),
    totalSales: sales.toFixed(2),
    totalCost: cost.toFixed(2),
    totalConfiguredCost: configured.toNumber(),
    costProfit: costProfit.toFixed(2),
    configuredProfit: configuredProfit.toNumber(),
    costProfitPercentage: sales.gt(0) ? costProfit.div(sales).times(100).toNumber() : 0,
    configuredProfitPercentage: configured.gt(0) ? configuredProfit.div(configured).times(100).toNumber() : 0,
  };
}
