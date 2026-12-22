import type { useItemMarketAnalysisModel } from "./itemMarketAnalysisModel";
import { MetricCard } from "./itemMarketAnalysisParts";
import { formatNumber } from "@/lib/formatNumber";
type Props = { model: ReturnType<typeof useItemMarketAnalysisModel> };
export function MarketSummary({ model: m }: Props) {
  const reportedProfit = m.data?.salesReportTotals?.profit ?? 0;
  const reportedRevenue = m.data?.salesReportTotals?.revenue ?? 0;
  const profitClass = reportedProfit < 0 ? "text-destructive-soft-foreground" : "text-success-soft-foreground";
  return (
    <>
      {m.comparableToSalesReport && m.salesReportReconciliation && (
        <div className="grid gap-3 sm:grid-cols-2">
          <MetricCard
            label="Sales Report Revenue (all sales, including credit)"
            value={m.formatAmount(m.salesReportReconciliation.totalSales)}
          />
          <MetricCard
            label="Sales Report Cost Profit (reconciled COGS)"
            value={m.formatAmount(m.salesReportReconciliation.adjustedCostProfit)}
          />
        </div>
      )}
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-5">
        <MetricCard label="Items" value={formatNumber(m.summary.itemCount)} />
        <MetricCard label="Imported Qty" value={formatNumber(m.summary.importedQty)} />
        <MetricCard
          label="Sold Qty (Sales Report)"
          value={formatNumber(m.data?.salesReportTotals?.soldQty ?? m.summary.soldQty)}
        />
        <MetricCard
          label="Total Sales (Sales Report)"
          value={m.formatAmount(m.data?.salesReportTotals?.revenue ?? m.summary.revenue)}
        />
        <div className="rounded-xl border bg-card p-4">
          <div className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
            Cost Profit (Sales Report)
          </div>
          <div className={`mt-1 text-xl font-semibold tabular-nums ${profitClass}`}>
            {m.data?.salesReportTotals ? m.formatAmount(reportedProfit) : "—"}
          </div>
          <div className="text-xs text-muted-foreground">
            {reportedRevenue ? ((reportedProfit / reportedRevenue) * 100).toFixed(1) : "0.0"}% margin
          </div>
        </div>
      </div>
    </>
  );
}
export function CompanySummaries({ model: m }: Props) {
  return (
    <>
      {m.multiCompany && m.companySummaries.length > 0 && (
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
          {m.companySummaries.map((company) => {
            const companyProfitClass =
              company.profit < 0 ? "text-destructive-soft-foreground" : "text-success-soft-foreground";
            return (
              <div key={company.companyId} className="rounded-xl border bg-card p-4">
                <div className="truncate text-sm font-semibold">{company.companyName}</div>
                <div className="mt-3 grid grid-cols-2 gap-x-4 gap-y-2 text-xs">
                  <div>
                    <div className="text-muted-foreground">Sold Qty</div>
                    <div className="font-medium tabular-nums">{formatNumber(company.soldQty)}</div>
                  </div>
                  <div>
                    <div className="text-muted-foreground">Revenue</div>
                    <div className="font-medium tabular-nums">{m.formatAmount(company.revenue)}</div>
                  </div>
                  <div>
                    <div className="text-muted-foreground">Profit</div>
                    <div className={`font-medium tabular-nums ${companyProfitClass}`}>
                      {m.formatAmount(company.profit)}
                    </div>
                  </div>
                  <div>
                    <div className="text-muted-foreground">Margin</div>
                    <div className="font-medium tabular-nums">{company.marginPct.toFixed(1)}%</div>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </>
  );
}
