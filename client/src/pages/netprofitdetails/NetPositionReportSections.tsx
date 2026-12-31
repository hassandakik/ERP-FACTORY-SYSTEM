import { SURFACE_CLASS } from "@/components/pageLook";
import { cn } from "@/lib/utils";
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
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { netprofitdetailsCatalog, netprofitdetailsText } from "@/i18n/catalog/netprofitdetails";

export function CurrencyContext({ data }: { data: NetProfitData }) {
  const { t, tNode } = useModuleTranslation(netprofitdetailsCatalog);
  const nativeCurrencies = Object.keys(data.currency?.nativeDebitByCurrency ?? {});
  return (
    <>
      {/* Only provisional totals need the warning; resolved historical rates are not news. */}
      {data?.currency?.totalsProvisional && (
        <Card className="border-warning-soft-border bg-warning-soft" data-testid="net-position-currency-context">
          <CardContent className="p-4 space-y-2">
            <div className="flex items-center justify-between gap-3 flex-wrap">
              <p className="text-sm font-semibold">{t("netprofitdetails.currencyContext")}</p>
              <Badge variant={data.currency.totalsProvisional ? "outline" : "secondary"}>
                {data.currency.totalsProvisional
                  ? t("netprofitdetails.provisional")
                  : t("netprofitdetails.historicalRatesResolved")}
              </Badge>
            </div>
            <p className="text-xs text-muted-foreground">
              {tNode("netprofitdetails.nativeBalancesRemainSeparate", { rateConvention: data.currency.rateConvention })}
            </p>
            {nativeCurrencies.length > 0 && (
              <div className="flex flex-wrap gap-x-5 gap-y-1 text-xs font-mono">
                {nativeCurrencies.map((currency) => (
                  <span key={currency}>
                    {tNode("netprofitdetails.debit", {
                      currency,
                      nativeDebitByCurrency: data.currency?.nativeDebitByCurrency[currency],
                    })}
                  </span>
                ))}
              </div>
            )}
            {data.currency.totalsProvisional && (
              <p className="text-xs text-warning-soft-foreground" role="status">
                {tNode("netprofitdetails.legacyForeignCurrencyEntries", {
                  unresolvedLegacyEntryCount: data.currency.unresolvedLegacyEntryCount,
                })}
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
          <details
            className={cn(SURFACE_CLASS, "space-y-3 p-4")}
            onToggle={(event) => setShowProfitComparison(event.currentTarget.open)}
          >
            <summary className="cursor-pointer text-sm font-semibold">{labels.reconcile}</summary>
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
  const { t, tNode } = useModuleTranslation(netprofitdetailsCatalog);
  const profit = partnerProfit(data);
  const hasSpPosProfitBaseline = Boolean(data.spPosProfitBaselineDate);
  return (
    <>
      {/* ── Partner capital / equity (Supplier Partner only) ── */}
      {showPartnerEquity && renderPartnerEquity(data, formatAmount)}

      {/* SP Partner: Realized POS Profit */}
      {(profit !== 0 || hasSpPosProfitBaseline) && (
        <Card data-testid="card-sp-pos-profit" className="overflow-hidden">
          <div className="bg-primary/10 dark:bg-primary/15 px-5 py-4">
            <div className="flex items-center justify-between gap-3 flex-wrap">
              <div className="flex items-center gap-3">
                <div className="p-2 rounded-lg bg-primary/15 text-primary">
                  <TrendingUp className="h-4 w-4" />
                </div>
                <div>
                  <div className="font-semibold text-base text-primary">
                    {t("netprofitdetails.realizedProfitPosSales")}
                  </div>
                  <div className="text-xs text-muted-foreground mt-0.5">
                    {tNode("netprofitdetails.supplierPartnerPosProfit", {
                      value: hasSpPosProfitBaseline
                        ? t("netprofitdetails.monthlyProfitFrom", {
                            spPosProfitPeriodStartDate:
                              data?.spPosProfitPeriodStartDate || data?.spPosProfitBaselineDate,
                          })
                        : t("netprofitdetails.monthlyProfitFrom", {
                            spPosProfitPeriodStartDate:
                              data?.spPosProfitPeriodStartDate || t("netprofitdetails.theFirstOfThis"),
                          }),
                    })}
                  </div>
                </div>
              </div>
              <span
                className={`text-2xl font-bold font-mono tabular-nums ${profit >= 0 ? "text-primary" : "text-destructive"}`}
              >
                {formatAmount(profit)}
              </span>
            </div>
          </div>
          <CardContent className="pt-3 pb-4">
            <div className="rounded-md overflow-hidden border border-border/60">
              <div className="flex items-center justify-between px-3 py-2.5 text-sm">
                <span className="text-foreground">{t("netprofitdetails.supplierPartnerPosProfit2")}</span>
                <span className="font-mono tabular-nums font-medium text-primary">{formatAmount(profit)}</span>
              </div>
              <div className="px-3 py-2 bg-muted/40 text-xs text-muted-foreground border-t border-border/50">
                {tNode("netprofitdetails.formulaSumOfSale", {
                  value: data?.spPosProfitPeriodStartDate
                    ? ` ${t("netprofitdetails.to", { spPosProfitPeriodStartDate: data.spPosProfitPeriodStartDate, spPosProfitAsOfDate: data.spPosProfitAsOfDate || t("netprofitdetails.today") })}`
                    : "",
                })}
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
      title={netprofitdetailsText("netprofitdetails.partnerCapitalEquity")}
      subtitle={netprofitdetailsText("netprofitdetails.equityAccountsExcludedFrom", {
        count: String(data?.equity?.accounts?.length || 0),
      })}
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
