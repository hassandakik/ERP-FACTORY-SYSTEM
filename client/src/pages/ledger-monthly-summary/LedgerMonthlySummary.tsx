import { DataTable } from "@/components/ui/data-table";
import { useState } from "react";
import { useLocation, useRoute } from "wouter";
import { useBackToParent } from "@/hooks/use-back-to-parent";
import { useEscapeToParent } from "@/hooks/use-escape-to-parent";
import { useQuery } from "@tanstack/react-query";
import { useAppMode, getModePrefix } from "@/contexts/AppModeContext";
import { formatNumber } from "@/lib/format";
import { drCrClass, creditPositiveBalanceClass } from "@/lib/balanceSide";
import { type Currency, useCurrencyContext } from "@/contexts/CurrencyContext";
import { useCompany } from "@/contexts/CompanyContext";
import { useDateFormat } from "@/contexts/DateFormatContext";
import { format } from "date-fns";
import { PageHeader } from "@/components/PageHeader";
import { TrendingUp, TrendingDown } from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { ErrorState } from "@/components/ui/page-state";
import { ReportPeriodFilter } from "@/components/ui/report-period-filter";
import { PeriodFilterValue, getDefaultPeriodValue } from "@/components/ui/period-filter";
import { BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer } from "recharts";
import { LedgerMonthlySummaryTable, type LedgerMonthlySummaryData } from "./LedgerMonthlySummaryTable";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { monthlySummaryCatalog } from "@/i18n/catalog/monthly-summary";

function formatSmartNumber(value: number): string {
  if (value === 0) return "0.00";
  if (Math.abs(value) >= 1000000) {
    return formatNumber(value / 1000000) + "M";
  }
  if (Math.abs(value) >= 1000) {
    return formatNumber(value / 1000) + "K";
  }
  return formatNumber(value);
}

/** Account id from the ledger-monthly route in any app mode. */
function useLedgerAccountIdParam(): number | null {
  const [, params] = useRoute("/ledger-monthly/:accountId");
  const [, factoryParams] = useRoute("/factory/ledger-monthly/:accountId");
  const [, propertiesParams] = useRoute("/properties/ledger-monthly/:accountId");
  const accountParam = params?.accountId || factoryParams?.accountId || propertiesParams?.accountId;
  return accountParam ? parseInt(accountParam, 10) : null;
}

function toChartData(data: LedgerMonthlySummaryData | undefined) {
  return (
    (data && Array.isArray(data.months) ? data.months : []).map((m) => ({
      name: m.monthName.substring(0, 3),
      debit: m.debit,
      credit: m.credit,
      balance: Math.abs(m.closingBalance),
    })) || []
  );
}

export default function LedgerMonthlySummary() {
  const { t, tNode } = useModuleTranslation(monthlySummaryCatalog);
  const { formatAmount } = useCurrencyContext();
  const { formatShortDate } = useDateFormat();
  const appMode = useAppMode();
  const { selectedCompany } = useCompany();
  const [, navigate] = useLocation();
  const handleBack = useBackToParent();
  const accountId = useLedgerAccountIdParam();

  const [periodFilter, setPeriodFilter] = useState<PeriodFilterValue>(getDefaultPeriodValue("this_year"));

  useEscapeToParent();

  const startDate = periodFilter.fromDate;
  const endDate = periodFilter.toDate;

  const { data, isLoading, isError, refetch } = useQuery<LedgerMonthlySummaryData>({
    queryKey: ["/api/reports/ledger-monthly-summary", accountId, startDate, endDate],
    queryFn: async () => {
      const response = await fetch(
        `/api/reports/ledger-monthly-summary/${accountId}?startDate=${startDate}&endDate=${endDate}`,
        { credentials: "include" }
      );
      if (!response.ok) throw new Error(t("monthly-summary.failedToFetchLedger"));
      return response.json();
    },
    enabled: !!accountId,
  });

  const chartData = toChartData(data);

  const handleMonthClick = (month: number, year: number) => {
    const prefix = getModePrefix(appMode);
    const startDate = format(new Date(year, month - 1, 1), "yyyy-MM-dd");
    const endDate = format(new Date(year, month, 0), "yyyy-MM-dd");
    navigate(`${prefix}/accounts?accountId=${accountId}&accountType=ledger&startDate=${startDate}&endDate=${endDate}`);
  };

  if (!accountId) {
    return (
      <div className="p-6">
        <p className="text-muted-foreground">{t("monthly-summary.invalidAccountId")}</p>
      </div>
    );
  }
  const renderTrendingDown = (activeData: NonNullable<typeof data>) =>
    activeData.grandTotal.closingBalance >= 0 ? (
      <TrendingUp className="h-4 w-4 text-success-soft-foreground" />
    ) : (
      <TrendingDown className="h-4 w-4 text-destructive-soft-foreground" />
    );
  const renderPeriodFilter = () => (
    <PageHeader
      title={data?.account?.name || t("monthly-summary.loading")}
      onBack={handleBack}
      meta={
        <>
          <span>{t("monthly-summary.ledgerMonthlySummary")}</span>
          {startDate && endDate && (
            <span>
              ·{" "}
              {t("monthly-summary.to", {
                startDate: formatShortDate(startDate),
                endDate: formatShortDate(endDate),
              })}
            </span>
          )}
        </>
      }
    >
      <ReportPeriodFilter jumpMode="day" value={periodFilter} onChange={setPeriodFilter} data-testid="period-filter" />
    </PageHeader>
  );
  return (
    <div className="min-h-dvh bg-background">
      {/* Header */}
      <div className="sm:px-4 sm:pt-4">{renderPeriodFilter()}</div>

      <div className="space-y-6 sm:p-4">
        {isLoading ? (
          <div className="space-y-4">
            <Skeleton className="h-[400px] w-full" />
            <Skeleton className="h-[300px] w-full" />
          </div>
        ) : isError && !data ? (
          <ErrorState onAction={() => void refetch()} actionLabel={t("monthly-summary.tryAgain")} />
        ) : data ? (
          <>
            {/* Monthly Table */}
            <LedgerMonthlySummaryTable
              data={data}
              formatShortDate={formatShortDate}
              formatAmount={formatAmount}
              handleMonthClick={handleMonthClick}
              scope={`${selectedCompany?.id ?? "none"}:${accountId}:${startDate}:${endDate}`}
            />

            {/* Historic rental allocations are verified from posted payment links.
                They intentionally do not alter the posted GL or cash vouchers. */}
            {data.rentServiceMonthPreview?.months?.length ? (
              <Card data-testid="rent-service-month-preview">
                <CardHeader className="pb-2">
                  <CardTitle className="text-sm">{t("monthly-summary.rentAllocatedByService")}</CardTitle>
                  <p className="text-xs text-muted-foreground">{t("monthly-summary.readOnlyReconciliationFrom")}</p>
                </CardHeader>
                <CardContent>
                  <div className="overflow-hidden rounded-lg border">
                    <DataTable
                      footerWhenEmpty
                      rows={data.rentServiceMonthPreview.months}
                      rowKey={(m) => m.month}
                      columns={[
                        {
                          id: "serviceMonth",
                          header: t("monthly-summary.serviceMonth"),
                          cell: (m) => m.monthName,
                          footer: t("monthly-summary.totalAllocated"),
                        },
                        {
                          id: "allocatedRentExpense",
                          header: t("monthly-summary.allocatedRentExpense"),
                          align: "end",
                          className: `font-mono font-semibold ${drCrClass("Dr")}`,
                          cell: (m) => tNode("monthly-summary.dr", { amount: formatAmount(m.amount) }),
                          footer: tNode("monthly-summary.dr2", {
                            total: formatAmount(data.rentServiceMonthPreview.total),
                          }),
                          footerClassName: `font-mono ${drCrClass("Dr")}`,
                        },
                      ]}
                    />
                  </div>
                </CardContent>
              </Card>
            ) : null}
            {/* Bar Chart */}
            <Card>
              <CardHeader className="pb-2">
                <CardTitle className="text-sm flex items-center gap-2">
                  {tNode("monthly-summary.monthlyTransactions", { renderTrendingDown: renderTrendingDown(data) })}
                </CardTitle>
              </CardHeader>
              <CardContent>
                <DebitCreditChart chartData={chartData} formatAmount={formatAmount} />
              </CardContent>
            </Card>

            {/* Summary Cards */}
            <div className="grid grid-cols-1 gap-3 min-[420px]:grid-cols-3 sm:gap-4">
              <Card>
                <CardContent className="p-4 text-center">
                  <p className="text-sm text-muted-foreground">{t("monthly-summary.openingBalance")}</p>
                  <p className="text-lg font-bold font-mono">{formatAmount(Math.abs(data.openingBalance))}</p>
                </CardContent>
              </Card>
              <Card>
                <CardContent className="p-4 text-center">
                  <p className="text-sm text-muted-foreground">{t("monthly-summary.currentTotal")}</p>
                  <p className="text-lg font-bold font-mono">
                    {formatAmount(data.grandTotal.debit - data.grandTotal.credit)}
                  </p>
                </CardContent>
              </Card>
              <Card>
                <CardContent className="p-4 text-center">
                  <p className="text-sm text-muted-foreground">{t("monthly-summary.closingBalance")}</p>
                  <p
                    className={`text-lg font-bold font-mono ${creditPositiveBalanceClass(
                      data.grandTotal.closingBalance
                    )}`}
                  >
                    {formatAmount(Math.abs(data.grandTotal.closingBalance))}
                  </p>
                </CardContent>
              </Card>
            </div>
          </>
        ) : (
          <Card>
            <CardContent className="p-8 text-center">
              <p className="text-muted-foreground">{t("monthly-summary.noDataAvailable")}</p>
            </CardContent>
          </Card>
        )}
      </div>
    </div>
  );
}

function DebitCreditChart({
  chartData,
  formatAmount,
}: {
  chartData: { name: string; debit: number; credit: number; balance: number }[];
  formatAmount: (amount: number | string | null | undefined, currency?: Currency) => string;
}) {
  const { t } = useModuleTranslation(monthlySummaryCatalog);
  return (
    <div className="h-[250px]">
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={chartData}>
          <CartesianGrid strokeDasharray="3 3" className="stroke-muted" />
          <XAxis dataKey="name" tick={{ fontSize: 12 }} className="text-muted-foreground" />
          <YAxis
            tick={{ fontSize: 12 }}
            className="text-muted-foreground"
            tickFormatter={(value) => formatSmartNumber(value)}
          />
          <Tooltip
            formatter={(value) => formatAmount(Number(value))}
            contentStyle={{
              backgroundColor: "hsl(var(--background))",
              border: "1px solid hsl(var(--border))",
              borderRadius: "6px",
            }}
          />
          <Bar dataKey="debit" fill="hsl(var(--chart-2))" name={t("monthly-summary.debit")} radius={[4, 4, 0, 0]} />
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}
