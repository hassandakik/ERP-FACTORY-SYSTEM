import { useQuery } from "@tanstack/react-query";
import { Card, CardContent } from "@/components/ui/card";
import { getDefaultPeriodValue } from "@/components/ui/period-filter";
import { useCurrencyContext } from "@/contexts/CurrencyContext";
import type { SalesReportSummaryResponse } from "@/lib/salesReportBandwidthClient";
import { erpCompanyDataKey } from "@/erp-core/erpData";
import { getQueryFn } from "@/lib/queryClient";

type Props = {
  companyId: number;
  fromDate?: string;
  toDate?: string;
};

/** Read the Sales Report itself, instead of deriving gross profit from balance-sheet movements. */
export function useErpNetPositionSalesProfit({ companyId, fromDate, toDate }: Props) {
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
  return useQuery({
    queryKey: erpCompanyDataKey(`/api/sales-report/summary?${params}`, companyId),
    queryFn: getQueryFn<SalesReportSummaryResponse>({ on401: "throw" }),
    staleTime: 30_000,
    retry: false,
  });
}

export function ErpNetPositionSalesProfit(props: Props) {
  const { fromDate, toDate } = props;
  const { formatAmount } = useCurrencyContext();
  const { data, isError } = useErpNetPositionSalesProfit(props);
  const totals = data?.totals;
  if (!totals || isError || ![totals.totalSales, totals.totalCost, totals.costProfit].every(Number.isFinite))
    return null;

  return (
    <Card data-testid="erp-net-position-sales-profit">
      <CardContent className="space-y-2 p-4">
        <h2 className="text-sm font-semibold">
          {fromDate || toDate ? "Sales Cost Profit for the selected period" : "Today’s Sales Cost Profit"}
        </h2>
        <dl className="grid gap-2 text-sm sm:grid-cols-3">
          {[
            ["Sales", totals.totalSales],
            ["Cost of sales", totals.totalCost],
            ["Cost Profit", totals.costProfit],
          ].map(([label, amount]) => (
            <div key={label}>
              <dt className="text-muted-foreground">{label}</dt>
              <dd className="font-semibold tabular-nums">{formatAmount(amount)}</dd>
            </div>
          ))}
        </dl>
        <p className="text-xs text-muted-foreground">
          This is the Sales Report’s gross profit, not the Net Position balance. Net Position also includes opening
          balances and non-sales movements.
        </p>
      </CardContent>
    </Card>
  );
}
