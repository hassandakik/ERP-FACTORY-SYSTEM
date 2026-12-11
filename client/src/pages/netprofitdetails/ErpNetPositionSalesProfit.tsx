import { differencePositionMoney } from "@shared/netPositionPeriodMovement";
import { useQuery } from "@tanstack/react-query";
import { Card, CardContent } from "@/components/ui/card";
import { getDefaultPeriodValue } from "@/components/ui/period-filter";
import { useCurrencyContext } from "@/contexts/CurrencyContext";
import type { SalesReportSummaryResponse } from "@/lib/salesReportBandwidthClient";
import { erpCompanyDataKey } from "@/erp-core/erpData";
import { getQueryFn } from "@/lib/queryClient";
import { API } from "@/lib/api/endpoints";
import {
  selectExpensePeriodReport,
  withExpenseParents,
  type ExpensePeriodBreakdown,
} from "../analyticslegacy/useAnalyticsLegacyWithExpenseParents";

type Props = {
  companyId: number;
  fromDate?: string;
  toDate?: string;
  reconciliation?: {
    whatWeHave: number;
    whatWeOwe: number;
    opening?: number;
    closing?: number;
    historicalStockDifference?: number;
    kinshasa?: { accessCash: number; salesReturns: number; postedSales: number; exactCost?: number };
    jnahIncome?: { accessMoney: number; salesReturns: number };
    mali?: { ledgerBasis?: number };
    zambiaAdjustments?: { accessCash: number; unrealizedFx: number; postedSales?: number };
    assets?: ReadonlyArray<{ name: string; value: number }>;
    liabilities?: ReadonlyArray<{ name: string; value: number }>;
    beiraBasis?: { opening: number; purchaseAndDutyCost: number; supplierReclassification: number };
    auditedStockDifferences?: ReadonlyArray<{ label: string; value: number }>;
  };
};

/** Compare the Sales Report and Analytics expense figures with same-period balance movements. */
export function ErpNetPositionSalesProfit({ companyId, fromDate, toDate, reconciliation }: Props) {
  const { formatHistoricalBaseAmount: formatAmount } = useCurrencyContext();
  const today = getDefaultPeriodValue("today");
  const dates = new URLSearchParams();
  if (reconciliation) {
    if (fromDate) dates.set("startDate", fromDate);
    if (toDate || fromDate) dates.set("endDate", toDate || today.toDate);
  } else {
    dates.set("startDate", fromDate || toDate || today.fromDate);
    dates.set("endDate", toDate || today.toDate);
  }
  const params = new URLSearchParams({
    ...Object.fromEntries(dates),
    grouping: "daily",
    mergeView: "true",
    profitFilter: "all",
  });
  const { data, isError } = useQuery({
    queryKey: erpCompanyDataKey(`${API.salesReport.summary.path}?${params}`, companyId),
    queryFn: getQueryFn<SalesReportSummaryResponse>({ on401: "throw" }),
    staleTime: 30_000,
    retry: false,
  });
  const expenseParams = new URLSearchParams(dates);
  expenseParams.set("includeStockMixing", "1");
  const expense = useQuery({
    queryKey: erpCompanyDataKey(`${API.reports.netProfitIndirectExpenses.path}?${expenseParams}`, companyId),
    queryFn: getQueryFn<ExpensePeriodBreakdown>({ on401: "throw" }),
    enabled: Boolean(reconciliation),
  });
  const totals = data?.totals;
  if (!totals || isError || ![totals.totalSales, totals.totalCost, totals.costProfit].every(Number.isFinite))
    return reconciliation && (isError || totals) ? (
      <p role="status" className="text-sm text-muted-foreground">
        Sales cost profit is unavailable for this period.
      </p>
    ) : null;

  const rows: Array<[string, number]> = [
    ["Sales", totals.totalSales],
    ["Cost of sales", totals.totalCost],
    ["Cost Profit", totals.costProfit],
  ];
  const indirect =
    reconciliation && expense.data && !expense.isError
      ? selectExpensePeriodReport(
          { direct: { accounts: [], total: 0 }, indirect: withExpenseParents(expense.data, []) },
          "indirect-expenses"
        )
      : undefined;
  if (indirect) rows.push(["Indirect expenses", indirect.total]);

  const operatingProfit = indirect ? differencePositionMoney(totals.costProfit, indirect.total) : undefined;
  const netPosition = reconciliation
    ? differencePositionMoney(reconciliation.whatWeHave, reconciliation.whatWeOwe)
    : undefined;
  const difference =
    operatingProfit !== undefined && netPosition !== undefined
      ? differencePositionMoney(netPosition, operatingProfit)
      : undefined;
  const zambiaAdjustments = reconciliation?.zambiaAdjustments;
  const jnah = reconciliation?.jnahIncome;
  const kinshasa = reconciliation?.kinshasa;
  const mixing = zambiaAdjustments || jnah || kinshasa ? 0 : (indirect?.stockMixing?.netExpense ?? 0);
  const historicalStockDifference = reconciliation?.historicalStockDifference ?? 0;
  const auditedStockDifferences = reconciliation?.auditedStockDifferences ?? [];
  const beiraBasis = reconciliation?.beiraBasis;
  const stockTotal = (reconciliation?.assets ?? [])
    .filter(({ name }) => name === "Inventory" || name === "Stock OTW")
    .reduce((sum, { value }) => differencePositionMoney(sum, -value), 0);
  const mali = reconciliation?.mali;
  if (mali && indirect) {
    const postedFx = indirect.accounts.find((account) => account.code === "FX-REVALUATION")?.balance ?? 0;
    rows.push([
      postedFx < 0 ? "FX gain already included in indirect expenses" : "FX loss already included in indirect expenses",
      Math.abs(postedFx),
    ]);
  }
  const maliBasis =
    mali?.ledgerBasis === undefined
      ? undefined
      : differencePositionMoney(mali.ledgerBasis + stockTotal + totals.totalCost + mixing, totals.totalSales);
  const beiraRows = beiraBasis
    ? [
        { label: "Net opening balances", value: beiraBasis.opening },
        { label: "Purchases reclassified to supplier clearing", value: beiraBasis.supplierReclassification },
        {
          label: "Stock and purchase-cost difference",
          value: differencePositionMoney(
            differencePositionMoney(stockTotal, -totals.totalCost),
            beiraBasis.purchaseAndDutyCost
          ),
        },
      ]
    : [];
  const beiraSubtotal = beiraRows.reduce((sum, row) => differencePositionMoney(sum, -row.value), 0);
  const beiraSubtotalLabel = fromDate
    ? "Change from opening balances, clearing and stock valuation"
    : "Opening Balance Net Position";
  const zambiaRows = zambiaAdjustments
    ? [
        { label: "Access Cash (indirect income)", value: zambiaAdjustments.accessCash },
        { label: "Unrealized FX gain or loss", value: zambiaAdjustments.unrealizedFx },
        ...(zambiaAdjustments.postedSales === undefined
          ? []
          : [
              {
                label: "Posted sales compared with Sales Report",
                value: differencePositionMoney(zambiaAdjustments.postedSales, totals.totalSales),
              },
            ]),
      ]
    : [];
  const kinshasaAllTime = Boolean(kinshasa && !fromDate && !toDate);
  const incomeRows = kinshasa
    ? [
        {
          label: "Posted sales compared with Sales Report",
          value: differencePositionMoney(kinshasa.postedSales, totals.totalSales),
        },
        { label: "Access Cash income", value: kinshasa.accessCash },
        { label: "Sales returns and allowances", value: kinshasa.salesReturns },
        ...(kinshasa.exactCost === undefined || expense.data?.inventoryCostBasisExpense != null
          ? []
          : [
              {
                label: "Recorded versus exact sales cost",
                value: differencePositionMoney(totals.totalCost, kinshasa.exactCost),
              },
            ]),
      ]
    : jnah
      ? [
          { label: "Access Money income", value: jnah.accessMoney },
          { label: "Sales returns and allowances", value: jnah.salesReturns },
        ]
      : zambiaRows;
  const showIncomeRows = Boolean(kinshasa || jnah || zambiaAdjustments);
  const bridgeRows = showIncomeRows
    ? incomeRows
    : beiraBasis
      ? beiraRows
      : [{ label: "Historical stock difference", value: historicalStockDifference }, ...auditedStockDifferences];
  const otherDifference =
    difference === undefined
      ? undefined
      : bridgeRows.reduce(
          (remaining, { value }) => differencePositionMoney(remaining, value),
          differencePositionMoney(difference, mixing)
        );
  const zambiaNetDeductions =
    indirect && zambiaAdjustments
      ? zambiaRows.reduce((deductions, { value }) => differencePositionMoney(deductions, value), indirect.total)
      : undefined;
  const signedAmount = (amount: number) => (amount > 0 ? `+${formatAmount(amount)}` : formatAmount(amount));

  return (
    <Card data-testid="erp-net-position-sales-profit">
      <CardContent className="space-y-2 p-4">
        <h2 className="text-sm font-semibold">
          {fromDate || toDate
            ? "Sales Cost Profit for the selected period"
            : reconciliation
              ? "All-Time Sales Cost Profit"
              : "Today’s Sales Cost Profit"}
        </h2>
        <dl className="grid gap-2 text-sm sm:grid-cols-3">
          {rows.map(([label, amount]) => (
            <div key={label}>
              <dt className="text-muted-foreground">{label}</dt>
              <dd className="font-semibold tabular-nums">{formatAmount(amount)}</dd>
            </div>
          ))}
        </dl>
        {!reconciliation ? (
          <p className="text-xs text-muted-foreground">
            Net Position shows balance-sheet balances or movements. Select a date range to compare period activity.
          </p>
        ) : expense.isPending || expense.isError ? (
          <p className="text-xs text-muted-foreground" role="status">
            {expense.isError ? "Indirect expenses are unavailable for this period." : "Loading indirect expenses."}
          </p>
        ) : indirect && operatingProfit !== undefined && netPosition !== undefined && difference !== undefined ? (
          <section aria-label="How profit connects to Net Position" className="space-y-3 border-t pt-3">
            <h3 className="text-sm font-semibold">How profit connects to Net Position</h3>
            <dl className="divide-y text-sm">
              {(
                [
                  ...(reconciliation.opening === undefined
                    ? []
                    : [["Net Position at the start", reconciliation.opening] as const]),
                  ["Profit after indirect expenses", operatingProfit],
                  ...(mali
                    ? [
                        ...(maliBasis === undefined
                          ? []
                          : [
                              [
                                fromDate ? "Change in opening and historical balances" : "Opening Balance Net Position",
                                maliBasis,
                              ] as const,
                            ]),
                        ["Remaining difference", differencePositionMoney(difference, maliBasis ?? 0)] as const,
                      ]
                    : showIncomeRows
                      ? [
                          ...incomeRows
                            .filter(({ value }) => value !== 0)
                            .map(({ label, value }) => [label, value] as const),
                          ...(kinshasa || jnah || otherDifference
                            ? [
                                [
                                  kinshasaAllTime ? "Opening Net Position Balance" : "Remaining difference",
                                  otherDifference ?? 0,
                                ] as const,
                              ]
                            : []),
                        ]
                      : beiraBasis
                        ? [
                            ...(mixing ? [["Stock mixing already reflected in inventory", mixing] as const] : []),
                            [beiraSubtotalLabel, beiraSubtotal] as const,
                            ["Remaining difference", otherDifference ?? 0] as const,
                          ]
                        : [["Difference between the reports", difference] as const]),
                  [fromDate ? "Net Position change" : "Net Position balance", netPosition],
                  ...(reconciliation.closing === undefined
                    ? []
                    : [["Net Position at the end", reconciliation.closing] as const]),
                ] as const
              ).map(([label, amount]) => (
                <div key={label} className="flex justify-between gap-3 py-2">
                  <dt>{label}</dt>
                  <dd className="font-semibold tabular-nums">
                    {label === "Difference between the reports" ? signedAmount(amount) : formatAmount(amount)}
                  </dd>
                </div>
              ))}
            </dl>
            {zambiaNetDeductions !== undefined && (
              <p className="text-sm" aria-label="Zambia Net Position comparison">
                Cost profit minus net deductions
                <span className="mt-1 block font-mono tabular-nums">
                  {formatAmount(totals.costProfit)} − {formatAmount(zambiaNetDeductions)} ={" "}
                  {formatAmount(differencePositionMoney(totals.costProfit, zambiaNetDeductions))}
                </span>
              </p>
            )}
            <p className="text-xs text-muted-foreground">
              {mali
                ? "Mali uses posted FX in indirect expenses. Opening Balance Net Position groups opening accounts, purchase clearing, historical stock and voucher differences, sales returns and rounding."
                : kinshasa
                  ? kinshasaAllTime
                    ? "Opening Net Position Balance is the calculated remainder after the listed adjustments. Its opening-stock component is still under review."
                    : "Stock mixing is included in indirect expenses. Remaining difference is the amount still to trace after the listed adjustments."
                  : jnah
                    ? "Access Money and sales returns are posted to income. Stock mixing and management adjustments shown in Indirect Expenses are already included in the expense total."
                    : zambiaAdjustments
                      ? "Net Position is what we have minus what we owe. Access Cash and the exchange-rate change explain how profit moves toward that balance."
                      : beiraBasis
                        ? "The subtotal combines the original opening balances, purchases later moved to supplier clearing, and stock valuation. Expand below to see each amount."
                        : "Net Position is what we have minus what we owe. The difference above is calculated from the two reports. It does not create a ledger entry."}
            </p>
            <details className="space-y-2 text-sm">
              <summary className="cursor-pointer font-medium">Show the amounts behind this calculation</summary>
              <dl className="space-y-1">
                {(
                  [
                    [fromDate ? "Change in what we have" : "What we have", reconciliation.whatWeHave],
                    [fromDate ? "Change in what we owe" : "What we owe", reconciliation.whatWeOwe],
                    ...(mixing === 0 || mali || beiraBasis
                      ? []
                      : [["Stock mixing already reflected in inventory", mixing] as const]),
                    ...bridgeRows
                      .filter(({ value }) => !mali && !showIncomeRows && value !== 0)
                      .map(({ label, value }) => [label, value] as const),
                    ...(!otherDifference || mali || showIncomeRows || beiraBasis
                      ? []
                      : [["Other amounts still to break down", otherDifference] as const]),
                  ] as const
                ).map(([label, amount]) => (
                  <div key={label} className="flex justify-between gap-3">
                    <dt>{label}</dt>
                    <dd className="tabular-nums">{formatAmount(amount)}</dd>
                  </div>
                ))}
              </dl>
            </details>
            {!!(reconciliation.assets?.length || reconciliation.liabilities?.length) && (
              <details className="space-y-2 text-sm">
                <summary className="cursor-pointer font-medium">What we have and what we owe by category</summary>
                <dl className="space-y-1">
                  {[
                    ...(reconciliation.assets ?? []).map(({ name, value }) => ["What we have", name, value] as const),
                    ...(reconciliation.liabilities ?? []).map(
                      ({ name, value }) => ["What we owe", name, value] as const
                    ),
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
            )}
          </section>
        ) : null}
      </CardContent>
    </Card>
  );
}
