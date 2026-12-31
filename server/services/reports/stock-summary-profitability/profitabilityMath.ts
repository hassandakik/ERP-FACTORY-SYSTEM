import type Decimal from "decimal.js";
import type { StockQuantity, StockSalesTotals } from "@shared/stockSummaryProfitability";
import { MoneyDecimal, sumMoney, toMoney } from "../../../lib/money";
import type { ReportSales } from "./reportRow";

const less = (left: Decimal | null, right: Decimal | null) =>
  left === null || right === null ? null : left.minus(right);

/** A line without a saved amount makes the total unknown, not smaller. */
function addKnown(values: readonly (Decimal | null)[]): Decimal | null {
  return values.some((value) => value === null) ? null : sumMoney(values);
}

export function addSales(sales: readonly ReportSales[]): ReportSales {
  return {
    soldQuantity: sumMoney(sales.map((row) => row.soldQuantity)),
    returnedQuantity: sumMoney(sales.map((row) => row.returnedQuantity)),
    grossSales: addKnown(sales.map((row) => row.grossSales)),
    returns: addKnown(sales.map((row) => row.returns)),
    costOfGoodsSold: addKnown(sales.map((row) => row.costOfGoodsSold)),
    missingCostLines: sales.reduce((count, row) => count + row.missingCostLines, 0),
  };
}

type SavedAmounts = { quantity: Decimal; amount: Decimal | null; cost: Decimal | null };

/** Something sold at no cost would read as pure profit, so it is counted and shown. */
const lacksCost = ({ quantity, cost }: SavedAmounts) => !quantity.isZero() && (cost === null || cost.isZero());

/** A sale, from the amount and the cost saved with it on its own day. Never today's rate. */
export function saleAmounts(saved: SavedAmounts): ReportSales {
  return {
    soldQuantity: saved.quantity,
    returnedQuantity: new MoneyDecimal(0),
    grossSales: saved.amount,
    returns: new MoneyDecimal(0),
    costOfGoodsSold: saved.cost,
    missingCostLines: lacksCost(saved) ? 1 : 0,
  };
}

/** A customer return: the refund lowers sales and the restored cost lowers the cost of sales. */
export function returnAmounts(saved: SavedAmounts): ReportSales {
  return {
    soldQuantity: new MoneyDecimal(0),
    returnedQuantity: saved.quantity,
    grossSales: new MoneyDecimal(0),
    returns: saved.amount,
    costOfGoodsSold: saved.cost?.negated() ?? null,
    missingCostLines: lacksCost(saved) ? 1 : 0,
  };
}

export function sumByUnit(rows: readonly { uom: string; quantity: Decimal }[]): StockQuantity[] {
  const byUnit = new Map<string, Decimal>();
  for (const row of rows) byUnit.set(row.uom, (byUnit.get(row.uom) ?? new MoneyDecimal(0)).plus(row.quantity));
  return [...byUnit]
    .filter(([, quantity]) => !quantity.isZero())
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([uom, quantity]) => ({ uom, quantity: quantity.toFixed() }));
}

/**
 * Add up sales and work out the ratios from the totals. A margin, price or
 * profit per unit is never averaged from the rows below it.
 */
export function totalSales(rows: readonly { uom: string; sales: ReportSales }[]): StockSalesTotals {
  const total = addSales(rows.map((row) => row.sales));
  const netQuantities = sumByUnit(
    rows.map((row) => ({ uom: row.uom, quantity: row.sales.soldQuantity.minus(row.sales.returnedQuantity) }))
  );
  const netSales = less(total.grossSales, total.returns);
  const grossProfit = less(netSales, total.costOfGoodsSold);
  const onlyQuantity = netQuantities.length === 1 ? toMoney(netQuantities[0].quantity) : null;
  const perUnit = (amount: Decimal | null) =>
    amount !== null && onlyQuantity?.gt(0) ? amount.div(onlyQuantity).toDecimalPlaces(6).toFixed() : null;
  return {
    netQuantities,
    grossSales: total.grossSales?.toFixed() ?? null,
    returns: total.returns?.toFixed() ?? null,
    netSales: netSales?.toFixed() ?? null,
    costOfGoodsSold: total.costOfGoodsSold?.toFixed() ?? null,
    grossProfit: grossProfit?.toFixed() ?? null,
    marginPercent:
      grossProfit !== null && netSales?.gt(0)
        ? grossProfit.div(netSales).times(100).toDecimalPlaces(6).toFixed()
        : null,
    averageSellingPrice: perUnit(netSales),
    profitPerUnit: perUnit(grossProfit),
    missingCostLines: total.missingCostLines,
  };
}
