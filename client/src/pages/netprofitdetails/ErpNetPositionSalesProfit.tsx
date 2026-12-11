import Decimal from "decimal.js";
import { useQuery } from "@tanstack/react-query";
import { Card, CardContent } from "@/components/ui/card";
import { getDefaultPeriodValue } from "@/components/ui/period-filter";
import { useCurrencyContext } from "@/contexts/CurrencyContext";
import type { SalesReportSummaryResponse } from "@/lib/salesReportBandwidthClient";
import { erpCompanyDataKey } from "@/erp-core/erpData";
import { getQueryFn } from "@/lib/queryClient";
import {
  selectExpensePeriodReport,
  withExpenseParents,
  type ExpensePeriodBreakdown,
} from "../analyticslegacy/useAnalyticsLegacyWithExpenseParents";

type Props = {
  companyId: number;
  fromDate?: string;
  toDate?: string;
  reconciliation?: { netPosition?: number; includeStockMixing: boolean };
};

/** Compare the Sales Report and Analytics expense figures with same-period balance movements. */
export function ErpNetPositionSalesProfit({ companyId, fromDate, toDate, reconciliation }: Props) {
  const { formatHistoricalBaseAmount: formatAmount } = useCurrencyContext();
  const today = getDefaultPeriodValue("today");
  const start = fromDate || toDate || today.fromDate;
  const end = toDate || today.toDate;
  const params = new URLSearchParams({
    startDate: start,
    endDate: end,
    grouping: "daily",
    mergeView: "true",
    profitFilter: "all",
  });
  const { data, isError } = useQuery({
    queryKey: erpCompanyDataKey(`/api/sales-report/summary?${params}`, companyId),
    queryFn: getQueryFn<SalesReportSummaryResponse>({ on401: "throw" }),
    staleTime: 30_000,
    retry: false,
  });
  const expenseParams = new URLSearchParams({ startDate: start, endDate: end });
  if (reconciliation?.includeStockMixing) expenseParams.set("includeStockMixing", "1");
  const expense = useQuery({
    queryKey: erpCompanyDataKey(`/api/reports/net-profit-statement/indirect-expenses?${expenseParams}`, companyId),
    queryFn: getQueryFn<ExpensePeriodBreakdown>({ on401: "throw" }),
    enabled: reconciliation?.netPosition !== undefined,
  });
  const totals = data?.totals;
  if (!totals || isError || ![totals.totalSales, totals.totalCost, totals.costProfit].every(Number.isFinite))
    return reconciliation?.netPosition !== undefined && (isError || totals) ? (
      <p role="status" className="text-sm text-muted-foreground">Sales cost profit is unavailable for this period.</p>
    ) : null;

  const netPosition = reconciliation?.netPosition;
  const rows: Array<[string, number]> = [
    ["Sales", totals.totalSales],
    ["Cost of sales", totals.totalCost],
    ["Cost Profit", totals.costProfit],
  ];
  if (netPosition !== undefined && expense.data && !expense.isError) {
    const indirect = withExpenseParents(expense.data, []);
    const { total } = selectExpensePeriodReport(
      { direct: { accounts: [], total: 0 }, indirect },
      "indirect-expenses",
    );
    const operatingProfit = new Decimal(totals.costProfit).minus(total).toDecimalPlaces(2);
    const difference = new Decimal(netPosition).minus(operatingProfit).toDecimalPlaces(2);
    rows.push(
      ["Indirect expenses", total],
      ["Cost profit less indirect expenses", operatingProfit.toNumber()],
      ["Net Position change", netPosition],
      ["Reconciliation difference", difference.toNumber()],
    );
  }

  return (
    <Card data-testid="erp-net-position-sales-profit">
      <CardContent className="space-y-2 p-4">
        <h2 className="text-sm font-semibold">
          {fromDate || toDate ? "Sales Cost Profit for the selected period" : "Today’s Sales Cost Profit"}
        </h2>
        <dl className="grid gap-2 text-sm sm:grid-cols-3">
          {rows.map(([label, amount]) => (
            <div key={label}>
              <dt className="text-muted-foreground">{label}</dt>
              <dd className="font-semibold tabular-nums">{formatAmount(amount)}</dd>
            </div>
          ))}
        </dl>
        {netPosition === undefined ? (
          <p className="text-xs text-muted-foreground">
            Net Position shows balance-sheet balances or movements. Select a date range to compare period activity.
          </p>
        ) : expense.isPending || expense.isError ? (
          <p className="text-xs text-muted-foreground" role="status">
            {expense.isError ? "Indirect expenses are unavailable for this period." : "Loading indirect expenses."}
          </p>
        ) : (
          <p className="text-xs text-muted-foreground">
            The difference compares the Net Position change with operating profit after indirect expenses.
            Other ledger movements and inventory valuation differences can contribute to this amount.
          </p>
        )}
      </CardContent>
    </Card>
  );
}
