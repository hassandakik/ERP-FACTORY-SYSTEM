import { differencePositionMoney } from "@shared/netPositionPeriodMovement";
import { Card, CardContent } from "@/components/ui/card";
import { useCurrencyContext } from "@/contexts/CurrencyContext";
import {
  bridgeExplanation,
  comparisonRows,
  detailRows,
  salesProfitBridge,
  type SalesProfitReconciliation,
} from "./erpNetPositionSalesProfitBridge";
import { useErpNetPositionSalesProfitReports } from "./useErpNetPositionSalesProfitReports";

type Props = {
  companyId: number;
  fromDate?: string;
  toDate?: string;
  reconciliation?: SalesProfitReconciliation;
};

/** Compare the Sales Report and Analytics expense figures with same-period balance movements. */
export function ErpNetPositionSalesProfit({ companyId, fromDate, toDate, reconciliation }: Props) {
  const { formatHistoricalBaseAmount: formatAmount } = useCurrencyContext();
  const { sales, expense, indirect } = useErpNetPositionSalesProfitReports(
    companyId,
    fromDate,
    toDate,
    Boolean(reconciliation)
  );
  const { data, isError } = sales;
  const totals = data?.totals;
  const renderProfitUnavailable = () => reconciliation && (isError || totals) ? (
      <p role="status" className="text-sm text-muted-foreground">
        Sales cost profit is unavailable for this period.
      </p>
    ) : null;
  if (!totals || isError || ![totals.totalSales, totals.totalCost, totals.costProfit].every(Number.isFinite))
    return renderProfitUnavailable();
  const bridge =
    reconciliation &&
    salesProfitBridge(totals, indirect, reconciliation, expense.data?.inventoryCostBasisExpense != null);
  const basis = bridge?.totals ?? totals;
  const rows: Array<[string, number]> = [
    [reconciliation?.zambiaAdjustments?.postedSales != null ? "Posted sales" : "Sales", basis.totalSales],
    ["Cost of sales", totals.totalCost],
    ["Cost Profit", basis.costProfit],
  ];
  if (indirect) rows.push(["Indirect expenses", indirect.total]);

  const mali = reconciliation?.mali;
  if (mali && indirect) {
    const postedFx = indirect.accounts.find((account) => account.code === "FX-REVALUATION")?.balance ?? 0;
    rows.push([
      postedFx < 0 ? "FX gain already included in indirect expenses" : "FX loss already included in indirect expenses",
      Math.abs(postedFx),
    ]);
  }
  const kinshasaAllTime = Boolean(reconciliation?.kinshasa && !fromDate && !toDate);
  const signedAmount = (amount: number) => (amount > 0 ? `+${formatAmount(amount)}` : formatAmount(amount));
  const renderReconciliation = () =>
    !reconciliation ? (
      <p className="text-xs text-muted-foreground">
        Net Position shows balance-sheet balances or movements. Select a date range to compare period activity.
      </p>
    ) : expense.isPending || expense.isError ? (
      <p className="text-xs text-muted-foreground" role="status">
        {expense.isError ? "Indirect expenses are unavailable for this period." : "Loading indirect expenses."}
      </p>
    ) : indirect && bridge?.difference !== undefined ? (
      <section aria-label="How profit connects to Net Position" className="space-y-3 border-t pt-3">
        <h3 className="text-sm font-semibold">How profit connects to Net Position</h3>
        <dl className="divide-y text-sm">
          {comparisonRows({ ...bridge, difference: bridge.difference }, reconciliation, fromDate, kinshasaAllTime).map(
            ([label, amount]) => (
              <div key={label} className="flex justify-between gap-3 py-2">
                <dt>{label}</dt>
                <dd className="font-semibold tabular-nums">
                  {label === "Difference between the reports" ? signedAmount(amount) : formatAmount(amount)}
                </dd>
              </div>
            )
          )}
        </dl>
        {bridge.zambiaNetDeductions !== undefined && (
          <p className="text-sm" aria-label="Zambia Net Position comparison">
            Cost profit minus net deductions
            <span className="mt-1 block font-mono tabular-nums">
              {formatAmount(basis.costProfit)} − {formatAmount(bridge.zambiaNetDeductions)} ={" "}
              {formatAmount(differencePositionMoney(basis.costProfit, bridge.zambiaNetDeductions))}
            </span>
          </p>
        )}
        <p className="text-xs text-muted-foreground">{bridgeExplanation(reconciliation, kinshasaAllTime)}</p>
        <details className="space-y-2 text-sm">
          <summary className="cursor-pointer font-medium">Show the amounts behind this calculation</summary>
          <dl className="space-y-1">
            {detailRows(bridge, reconciliation, fromDate).map(([label, amount]) => (
              <div key={label} className="flex justify-between gap-3">
                <dt>{label}</dt>
                <dd className="tabular-nums">{formatAmount(amount)}</dd>
              </div>
            ))}
          </dl>
        </details>
        {buildReconciliationAssets(reconciliation, formatAmount)}
      </section>
    ) : null;
  const renderProfitHeading = () => <h2 className="text-sm font-semibold">
    {fromDate || toDate
      ? "Sales Cost Profit for the selected period"
      : reconciliation
        ? "All-Time Sales Cost Profit"
        : "Today’s Sales Cost Profit"}
  </h2>;
  return (
    <Card data-testid="erp-net-position-sales-profit">
      <CardContent className="space-y-2 p-4">
        {renderProfitHeading()}
        <dl className="grid gap-2 text-sm sm:grid-cols-3">
          {rows.map(([label, amount]) => (
            <div key={label}>
              <dt className="text-muted-foreground">{label}</dt>
              <dd className="font-semibold tabular-nums">{formatAmount(amount)}</dd>
            </div>
          ))}
        </dl>
        {renderReconciliation()}
      </CardContent>
    </Card>
  );
}

function buildReconciliationAssets(
  reconciliation: NonNullable<Props["reconciliation"]>,
  formatAmount: ReturnType<typeof useCurrencyContext>["formatHistoricalBaseAmount"]
) {
  return (
    !!(reconciliation.assets?.length || reconciliation.liabilities?.length) && (
      <details className="space-y-2 text-sm">
        <summary className="cursor-pointer font-medium">What we have and what we owe by category</summary>
        <dl className="space-y-1">
          {[
            ...(reconciliation.assets ?? []).map(({ name, value }) => ["What we have", name, value] as const),
            ...(reconciliation.liabilities ?? []).map(({ name, value }) => ["What we owe", name, value] as const),
          ].map(([side, name, value]) => (
            <div key={`${side}:${name}`} className="flex justify-between gap-3">
              <dt>
                {side} · {name}
              </dt>
              <dd className="tabular-nums">{formatAmount(value)}</dd>
            </div>
          ))}
        </dl>
      </details>
    )
  );
}
