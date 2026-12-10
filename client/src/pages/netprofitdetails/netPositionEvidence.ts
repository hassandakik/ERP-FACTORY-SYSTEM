import Decimal from "decimal.js";
import type { NetProfitData } from "../NetProfitDetailsTypes";

const ExactDecimal = Decimal.clone({ precision: 40, rounding: Decimal.ROUND_HALF_UP });

function finiteAmount(value: unknown): number | null {
  return typeof value === "number" && Number.isFinite(value) ? value : null;
}

function difference(total: number | null, rows: readonly { value: number }[] | undefined): number | null {
  if (total === null || !Array.isArray(rows)) return null;
  let listed = new ExactDecimal(0);
  for (const row of rows) {
    const value = finiteAmount(row?.value);
    if (value === null) return null;
    listed = listed.plus(value);
  }
  return new ExactDecimal(total).minus(listed).toDecimalPlaces(2).toNumber();
}

function equityContribution(data: NetProfitData): number | null {
  if (!data.equity) return 0;
  if (data.equity.includedInNetPosition === false) return 0;
  if (data.equity.includedInNetPosition === true) return finiteAmount(data.equity.total);
  return null;
}

function formulaDifference(data: NetProfitData, equity: number | null): number | null {
  const assets = finiteAmount(data.forUsTotal);
  const liabilities = finiteAmount(data.onUsTotal);
  const reported = finiteAmount(data.netPosition);
  if (assets === null || liabilities === null || reported === null || equity === null) return null;
  const expected = new ExactDecimal(assets).minus(liabilities).plus(equity).toDecimalPlaces(2);
  return new ExactDecimal(reported).minus(expected).toDecimalPlaces(2).toNumber();
}

export type MovementSales = { totalSales: number; totalCost: number; costProfit: number };

function periodMovement(data: NetProfitData, sales?: MovementSales) {
  const balances = data.periodBalances;
  if (
    !balances ||
    balances.provisional ||
    data.currency?.totalsProvisional ||
    !sales ||
    ![
      balances.opening,
      balances.closing,
      sales.totalSales,
      sales.totalCost,
      sales.costProfit,
      data.expensesTotal,
      data.netPosition,
    ].every(Number.isFinite) ||
    !Array.isArray(data.forUs?.accounts) ||
    !Array.isArray(data.onUs?.accounts)
  )
    return null;
  const round = (x: Decimal) => x.toDecimalPlaces(2).toNumber();
  const opening = new ExactDecimal(balances.opening);
  const closing = new ExactDecimal(balances.closing);
  const change = round(closing.minus(opening));
  if (
    change !== data.netPosition ||
    round(new ExactDecimal(sales.totalSales).minus(sales.totalCost)) !== sales.costProfit
  )
    return null;
  const accounts = data.forUs.accounts;
  if (accounts.some((row) => finiteAmount(row.value) === null)) return null;
  const sum = (rows: typeof accounts) => rows.reduce((total, row) => total.plus(row.value), new ExactDecimal(0));
  const otw = accounts.filter((row) => row.code === "STOCK_OTW" || row.category === "Stock OTW");
  const stock = accounts.filter(
    (row) => !otw.includes(row) && (row.category === "Inventory" || row.name === "Stock In Hand / Stock on Floor")
  );
  const stockInHandChange = sum(stock);
  const stockOtwChange = sum(otw);
  const stockBeyondSales = stockInHandChange.plus(sales.totalCost);
  const afterExpenses = new ExactDecimal(sales.costProfit).minus(data.expensesTotal);
  const remainingMovement = new ExactDecimal(change).minus(afterExpenses).minus(stockBeyondSales).minus(stockOtwChange);
  return {
    opening: balances.opening,
    closing: balances.closing,
    change,
    costProfit: sales.costProfit,
    expenses: round(new ExactDecimal(0).minus(data.expensesTotal)),
    afterExpenses: round(afterExpenses),
    stockBeyondSales: round(stockBeyondSales),
    stockInHandChange: round(stockInHandChange),
    stockOtwChange: round(stockOtwChange),
    remainingMovement: round(remainingMovement),
  };
}

/** Explain the displayed projection, without treating it as a new source of ledger truth. */
export function buildNetPositionEvidence(data: NetProfitData, sales?: MovementSales) {
  const equity = equityContribution(data);
  const assets = finiteAmount(data.forUsTotal);
  const liabilities = finiteAmount(data.onUsTotal);
  return {
    reportLabel: data.netPositionLabel,
    assets,
    liabilities,
    equityContribution: equity,
    reportedNetPosition: finiteAmount(data.netPosition),
    formulaDifference: formulaDifference(data, equity),
    assetLineDifference: difference(assets, data.forUs?.accounts),
    liabilityLineDifference: difference(liabilities, data.onUs?.accounts),
    assetCategories: data.forUs?.breakdown ?? [],
    liabilityCategories: data.onUs?.breakdown ?? [],
    movement: periodMovement(data, sales),
    provisionalCurrency: data.currency?.totalsProvisional ?? null,
  };
}
