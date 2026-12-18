import { useState } from "react";
import { useLocation, useRoute } from "wouter";
import { useBackToParent } from "@/hooks/use-back-to-parent";
import { useEscapeToParent } from "@/hooks/use-escape-to-parent";
import { useQuery } from "@tanstack/react-query";
import { useAppMode, getModePrefix } from "@/contexts/AppModeContext";
import { formatNumber, drCrClass, creditPositiveBalanceClass } from "@/lib/formatNumber";
import { useCurrencyContext } from "@/contexts/CurrencyContext";
import { useCompany } from "@/contexts/CompanyContext";
import { useDateFormat } from "@/contexts/DateFormatContext";
import { format } from "date-fns";
import { PageHeader } from "@/components/PageHeader";
import { TrendingUp, TrendingDown } from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Skeleton } from "@/components/ui/skeleton";
import { ErrorState } from "@/components/ui/page-state";
import { PeriodFilter, PeriodFilterValue, getDefaultPeriodValue } from "@/components/ui/period-filter";
import { useDateJump } from "@/hooks/use-date-jump";
import { BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer } from "recharts";
import { LedgerMonthlySummaryTable, type LedgerMonthlySummaryData } from "./LedgerMonthlySummaryTable";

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
  const { formatAmount } = useCurrencyContext();
  const { formatShortDate } = useDateFormat();
  const appMode = useAppMode();
  const { selectedCompany } = useCompany();
  const [, navigate] = useLocation();
  const handleBack = useBackToParent();
  const accountId = useLedgerAccountIdParam();

  const [periodFilter, setPeriodFilter] = useState<PeriodFilterValue>(getDefaultPeriodValue("this_year"));
  useDateJump((date) => setPeriodFilter({ fromDate: date, toDate: date, preset: "custom" }));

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
      if (!response.ok) throw new Error("Failed to fetch ledger monthly summary");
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
        <p className="text-muted-foreground">Invalid account ID</p>
      </div>
    );
  }
  const renderTrendingDown = (activeData: NonNullable<typeof data>) => activeData.grandTotal.closingBalance >= 0 ? (
      <TrendingUp className="h-4 w-4 text-success-soft-foreground" />
    ) : (
      <TrendingDown className="h-4 w-4 text-destructive-soft-foreground" />
    );
  const renderPeriodFilter = () => <PageHeader
          title={data?.account?.name || "Loading..."}
          onBack={handleBack}
          meta={
            <>
              <span>Ledger Monthly Summary</span>
              {startDate && endDate && <span>· {`${formatShortDate(startDate)} to ${formatShortDate(endDate)}`}</span>}
            </>
          }
        >
          <PeriodFilter value={periodFilter} onChange={setPeriodFilter} data-testid="period-filter" />
        </PageHeader>;
  return (
    <div className="min-h-dvh bg-background">
      {/* Header */}
      <div className="sm:px-4 sm:pt-4">
        {renderPeriodFilter()}
      </div>

      <div className="space-y-6 sm:p-4">
        {isLoading ? (
          <div className="space-y-4">
            <Skeleton className="h-[400px] w-full" />
            <Skeleton className="h-[300px] w-full" />
          </div>
        ) : isError && !data ? (
          <ErrorState onAction={() => void refetch()} actionLabel="Try again" />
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
                  <CardTitle className="text-sm">Rent allocated by service month</CardTitle>
                  <p className="text-xs text-muted-foreground">
                    Read-only reconciliation from the paid rental subledger. January's original cash payments remain
                    dated January 1. This schedule is not a posted journal and does not replace the gross debit/credit
                    ledger or financial statements.
                  </p>
                </CardHeader>
                <CardContent>
                  <div className="overflow-hidden rounded-lg border">
                    <Table mobileLayout="cards">
                      <TableHeader>
                        <TableRow>
                          <TableHead>Service month</TableHead>
                          <TableHead className="text-end">Allocated rent expense</TableHead>
                        </TableRow>
                      </TableHeader>
                      <TableBody>
                        {data.rentServiceMonthPreview.months.map((m) => (
                          <TableRow key={m.month}>
                            <TableCell>{m.monthName}</TableCell>
                            <TableCell className={`text-end font-mono font-semibold ${drCrClass("Dr")}`}>
                              {formatAmount(m.amount)} Dr
                            </TableCell>
                          </TableRow>
                        ))}
                        <TableRow className="bg-muted/40 font-bold">
                          <TableCell>Total allocated</TableCell>
                          <TableCell className={`text-end font-mono ${drCrClass("Dr")}`}>
                            {formatAmount(data.rentServiceMonthPreview.total)} Dr
                          </TableCell>
                        </TableRow>
                      </TableBody>
                    </Table>
                  </div>
                </CardContent>
              </Card>
            ) : null}
            {/* Bar Chart */}
            <Card>
              <CardHeader className="pb-2">
                <CardTitle className="text-sm flex items-center gap-2">
                  {renderTrendingDown(data)}
                  Monthly Transactions
                </CardTitle>
              </CardHeader>
              <CardContent>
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
                      <Bar dataKey="debit" fill="hsl(var(--chart-2))" name="Debit" radius={[4, 4, 0, 0]} />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              </CardContent>
            </Card>

            {/* Summary Cards */}
            <div className="grid grid-cols-1 gap-3 min-[420px]:grid-cols-3 sm:gap-4">
              <Card>
                <CardContent className="p-4 text-center">
                  <p className="text-sm text-muted-foreground">Opening Balance</p>
                  <p className="text-lg font-bold font-mono">{formatAmount(Math.abs(data.openingBalance))}</p>
                </CardContent>
              </Card>
              <Card>
                <CardContent className="p-4 text-center">
                  <p className="text-sm text-muted-foreground">Current Total</p>
                  <p className="text-lg font-bold font-mono">
                    {formatAmount(data.grandTotal.debit - data.grandTotal.credit)}
                  </p>
                </CardContent>
              </Card>
              <Card>
                <CardContent className="p-4 text-center">
                  <p className="text-sm text-muted-foreground">Closing Balance</p>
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
              <p className="text-muted-foreground">No data available</p>
            </CardContent>
          </Card>
        )}
      </div>
    </div>
  );
}
