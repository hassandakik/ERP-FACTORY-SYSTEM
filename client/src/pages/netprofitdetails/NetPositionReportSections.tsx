import { useReportControlLabels } from "@/i18n/reportControlLabels";
import { ErpNetPositionSalesProfit } from "./ErpNetPositionSalesProfit";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { TrendingUp } from "lucide-react";
import { SidePanel } from "./NetPositionSidePanel";
import type { useNetProfitDetailsState } from "./useNetProfitDetailsState";
import type { useNetProfitReportAccess } from "./useNetProfitReportAccess";
import type { NetProfitData } from "./NetProfitDetailsTypes";

type ReportState = ReturnType<typeof useNetProfitDetailsState>;
type Access = ReturnType<typeof useNetProfitReportAccess>;

import { buildProfitReconciliation } from "./netPositionReportModel";

export function CurrencyContext({ data }: { data: NetProfitData }) {
  const nativeCurrencies = Object.keys(data.currency?.nativeDebitByCurrency ?? {});
  return (
    <>
      {/* Only provisional totals need the warning; resolved historical rates are not news. */}
      {data?.currency?.totalsProvisional && (
        <Card className="border-warning-soft-border bg-warning-soft" data-testid="net-position-currency-context">
          <CardContent className="p-4 space-y-2">
            <div className="flex items-center justify-between gap-3 flex-wrap">
              <p className="text-sm font-semibold">Currency context</p>
              <Badge variant={data.currency.totalsProvisional ? "outline" : "secondary"}>
                {data.currency.totalsProvisional ? "Provisional" : "Historical rates resolved"}
              </Badge>
            </div>
            <p className="text-xs text-muted-foreground">
              Native balances remain separate; historical base values use the {data.currency.rateConvention} convention.
            </p>
            {nativeCurrencies.length > 0 && (
              <div className="flex flex-wrap gap-x-5 gap-y-1 text-xs font-mono">
                {nativeCurrencies.map((currency) => (
                  <span key={currency}>
                    {currency} debit {data.currency?.nativeDebitByCurrency[currency]}
                  </span>
                ))}
              </div>
            )}
            {data.currency.totalsProvisional && (
              <p className="text-xs text-warning-soft-foreground" role="status">
                {data.currency.unresolvedLegacyEntryCount} legacy foreign-currency entries remain unresolved and are
                excluded from reliable base totals.
              </p>
            )}
          </CardContent>
        </Card>
      )}
    </>
  );
}

export function ProfitComparison({
  access,
  data,
  fromDate,
  toDate,
  showPositionComparison,
  showProfitComparison,
  setShowProfitComparison,
}: {
  access: Access;
  data: NetProfitData;
  fromDate?: string;
  toDate?: string;
  showPositionComparison: boolean;
  showProfitComparison: boolean;
  setShowProfitComparison: (value: boolean) => void;
}) {
  const labels = useReportControlLabels();
  const { selectedCompany, roleReady } = access;
  return (
    <>
      {roleReady &&
        selectedCompany?.companyType === "erp" &&
        (showPositionComparison ? (
          <details className="space-y-2" onToggle={(event) => setShowProfitComparison(event.currentTarget.open)}>
            <summary className="cursor-pointer text-sm font-medium">{labels.reconcile}</summary>
            {showProfitComparison && (
              <ErpNetPositionSalesProfit
                companyId={selectedCompany.id}
                fromDate={fromDate}
                toDate={toDate}
                reconciliation={buildProfitReconciliation(data, selectedCompany, fromDate, toDate)}
              />
            )}
          </details>
        ) : (
          <ErpNetPositionSalesProfit companyId={selectedCompany.id} fromDate={fromDate} toDate={toDate} />
        ))}
    </>
  );
}

export function PartnerResults({
  data,
  formatAmount,
  showPartnerEquity,
}: {
  data: NetProfitData;
  formatAmount: ReportState["formatAmount"];
  showPartnerEquity: boolean;
}) {
  const profit = partnerProfit(data);
  const hasSpPosProfitBaseline = Boolean(data.spPosProfitBaselineDate);
  return (
    <>
      {/* ── Partner capital / equity (Supplier Partner only) ── */}
      {showPartnerEquity && renderPartnerEquity(data, formatAmount)}

      {/* SP Partner: Realized POS Profit */}
      {(profit !== 0 || hasSpPosProfitBaseline) && (
        <Card data-testid="card-sp-pos-profit" className="overflow-hidden">
          <div className="bg-blue-500/10 dark:bg-blue-500/15 px-5 py-4">
            <div className="flex items-center justify-between gap-3 flex-wrap">
              <div className="flex items-center gap-3">
                <div className="p-2 rounded-lg bg-blue-100 dark:bg-blue-900/50 text-blue-600 dark:text-blue-400">
                  <TrendingUp className="h-4 w-4" />
                </div>
                <div>
                  <div className="font-semibold text-base text-blue-600 dark:text-blue-400">
                    Realized Profit (POS Sales)
                  </div>
                  <div className="text-xs text-muted-foreground mt-0.5">
                    Supplier partner POS profit —{" "}
                    {hasSpPosProfitBaseline
                      ? `monthly profit from ${data?.spPosProfitPeriodStartDate || data?.spPosProfitBaselineDate}`
                      : `monthly profit from ${data?.spPosProfitPeriodStartDate || "the first of this month"}`}
                  </div>
                </div>
              </div>
              <span
                className={`text-2xl font-bold font-mono tabular-nums ${profit >= 0 ? "text-blue-600 dark:text-blue-400" : "text-destructive"}`}
              >
                {formatAmount(profit)}
              </span>
            </div>
          </div>
          <CardContent className="pt-3 pb-4">
            <div className="rounded-md overflow-hidden border border-border/60">
              <div className="flex items-center justify-between px-3 py-2.5 text-sm">
                <span className="text-foreground">Supplier Partner POS Profit</span>
                <span className="font-mono tabular-nums font-medium text-blue-600 dark:text-blue-400">
                  {formatAmount(profit)}
                </span>
              </div>
              <div className="px-3 py-2 bg-muted/40 text-xs text-muted-foreground border-t border-border/50">
                Formula: Sum of (sale price − cost price) for sales in this month
                {data?.spPosProfitPeriodStartDate
                  ? ` (${data.spPosProfitPeriodStartDate} to ${data.spPosProfitAsOfDate || "today"})`
                  : ""}
                . Prior months remain available through the date filter.
              </div>
            </div>
          </CardContent>
        </Card>
      )}
    </>
  );
}

function renderPartnerEquity(data: NetProfitData, formatAmount: ReportState["formatAmount"]) {
  return (
    <SidePanel
      id="equity"
      title="Partner Capital / Equity"
      subtitle={`${data?.equity?.accounts?.length || 0} equity accounts — excluded from Net Position totals`}
      side="equity"
      total={data?.equity?.total ?? 0}
      accounts={data?.equity?.accounts || []}
      formatAmount={formatAmount}
    />
  );
}
function partnerProfit(data: NetProfitData) {
  return data.spPosProfit ?? 0;
}
