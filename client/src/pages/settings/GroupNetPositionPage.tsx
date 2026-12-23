import { BrowseDateNavigation } from "@/components/ui/browse-date-navigation";
import { useUsdReportProjection } from "@/hooks/use-usd-report-projection";
import { RowsExportMenu } from "@/components/export/RowsExportMenu";
import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { ArrowDownRight, ArrowLeft, ArrowUpRight, CalendarDays, Info, RefreshCw, Scale } from "lucide-react";
import { apiRequest } from "@/lib/queryClient";
import { useCurrencyContext } from "@/contexts/CurrencyContext";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { ExportButton } from "@/components/export/ReportExportMenu";
import { useToast } from "@/hooks/use-toast";
import { downloadFromUrl, exportFileName } from "@/lib/exportFile";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { todayStr, CompanyCard, type GroupNetPositionData } from "./GroupNetPositionPageParts";
import { MobileCardsTable } from "@/components/ui/mobile-cards-table";
import { SectionHeading } from "@/components/ui/section-heading";
import { voidAsync } from "@/lib/voidAsync";

export function GroupNetPositionPage({ onBack }: { onBack: () => void }) {
  const { formatAmount: formatDisplayAmount } = useCurrencyContext();
  const projection = useUsdReportProjection();
  const [asOfDate, setAsOfDate] = useState(todayStr());
  const [refreshGeneration, setRefreshGeneration] = useState(0);
  const [exporting, setExporting] = useState(false);
  const { toast } = useToast();

  const formatAmount = (amount: number) => {
    if (amount < 0) return `-${formatDisplayAmount(Math.abs(amount))}`;
    return formatDisplayAmount(amount);
  };

  const { data, isLoading, error, refetch, isFetching } = useQuery<GroupNetPositionData>({
    queryKey: ["/api/stats/group-net-position", asOfDate, refreshGeneration],
    queryFn: async () => {
      const refreshParam = refreshGeneration > 0 ? "&refresh=1" : "";
      const response = await apiRequest(
        "GET",
        `/api/stats/group-net-position?toDate=${encodeURIComponent(asOfDate)}${refreshParam}`
      );
      if (!response.ok) throw new Error(await response.text());
      return response.json();
    },
    staleTime: 5 * 60 * 1000,
  });

  const exportExcel = async () => {
    setExporting(true);
    try {
      await downloadFromUrl(`/api/stats/group-net-position-excel?toDate=${encodeURIComponent(asOfDate)}`, {
        fileName: exportFileName("group net position", "xlsx", { date: asOfDate }),
      });
    } catch (error) {
      toast({
        title: "Export failed",
        description: error instanceof Error ? error.message : "Please try again.",
        variant: "destructive",
      });
    } finally {
      setExporting(false);
    }
  };

  return (
    <div className="space-y-5 max-w-[1500px] mx-auto" data-testid="group-net-position-page">
      <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
        <div className="flex items-start gap-3">
          <Button variant="outline" size="icon" onClick={onBack} aria-label="Back to System Tools">
            <ArrowLeft className="h-4 w-4 rtl:-scale-x-100" />
          </Button>
          <div>
            <div className="flex items-center gap-2 flex-wrap">
              <SectionHeading>Group Net Position</SectionHeading>
              <Badge variant="secondary">ERP only</Badge>
            </div>
            <p className="text-sm text-muted-foreground mt-1">
              Combined What We Have, What We Owe, and Net Position across active ERP companies. Supplier Partner,
              Factory, and Properties are excluded. Amounts use a common USD basis and are shown in{" "}
              {projection.currencyCode} using the active company’s display rate.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-end gap-2">
          <div className="space-y-1">
            <label
              htmlFor="group-net-position-date"
              className="text-xs font-medium text-muted-foreground flex items-center gap-1.5"
            >
              <CalendarDays className="h-3.5 w-3.5" /> As of date
            </label>
            <BrowseDateNavigation
              value={asOfDate}
              onChange={setAsOfDate}
              scopeKey="group-net-position"
              max={todayStr()}
            >
              <Input
                type="date"
                value={asOfDate}
                max={todayStr()}
                onChange={(event) => setAsOfDate(event.target.value || todayStr())}
                className="w-full sm:w-[170px]"
                id="group-net-position-date"
                data-testid="input-group-net-position-date"
              />
            </BrowseDateNavigation>
          </div>
          <Button variant="outline" onClick={() => setRefreshGeneration((value) => value + 1)} disabled={isFetching}>
            <RefreshCw className={`h-4 w-4 me-2 ${isFetching ? "animate-spin" : ""}`} /> Refresh
          </Button>
          <div className="flex flex-col gap-1">
            <ExportButton kind="excel" busy={exporting} onClick={voidAsync(exportExcel)} disabled={!data} />
            <span className="text-[11px] text-muted-foreground text-center">Original USD workbook</span>
          </div>
          {data && <GroupViewingExport data={data} />}
        </div>
      </div>

      {isLoading ? (
        <div className="space-y-4">
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            {[0, 1, 2].map((key) => (
              <Skeleton key={key} className="h-32 rounded-xl" />
            ))}
          </div>
          <Skeleton className="h-72 rounded-xl" />
        </div>
      ) : error || !data ? (
        <Card>
          <CardContent className="py-10 text-center">
            <p className="font-medium">Group Net Position could not be loaded.</p>
            <p className="text-sm text-muted-foreground mt-1">
              {error instanceof Error ? error.message : "Unknown error"}
            </p>
            <Button className="mt-4" variant="outline" onClick={voidAsync(() => refetch())}>
              Try Again
            </Button>
          </CardContent>
        </Card>
      ) : (
        <>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <Card className="border-success-soft-border">
              <CardContent className="p-5">
                <div className="flex items-center justify-between gap-4">
                  <div>
                    <p className="text-xs uppercase tracking-wide text-muted-foreground">Total What We Have</p>
                    <p className="text-2xl font-bold font-mono tabular-nums text-success-soft-foreground mt-2">
                      {formatAmount(data.totals.forUsTotal)}
                    </p>
                  </div>
                  <div className="h-10 w-10 rounded-xl bg-success-soft text-success-soft-foreground flex items-center justify-center">
                    <ArrowUpRight className="h-5 w-5" />
                  </div>
                </div>
              </CardContent>
            </Card>
            <Card className="border-destructive-soft-border">
              <CardContent className="p-5">
                <div className="flex items-center justify-between gap-4">
                  <div>
                    <p className="text-xs uppercase tracking-wide text-muted-foreground">Total What We Owe</p>
                    <p className="text-2xl font-bold font-mono tabular-nums text-destructive-soft-foreground mt-2">
                      {formatAmount(data.totals.onUsTotal)}
                    </p>
                  </div>
                  <div className="h-10 w-10 rounded-xl bg-destructive-soft text-destructive-soft-foreground flex items-center justify-center">
                    <ArrowDownRight className="h-5 w-5" />
                  </div>
                </div>
              </CardContent>
            </Card>
            <Card
              className={data.totals.netPosition >= 0 ? "border-success-soft-border" : "border-destructive-soft-border"}
            >
              <CardContent className="p-5">
                <div className="flex items-center justify-between gap-4">
                  <div>
                    <p className="text-xs uppercase tracking-wide text-muted-foreground">Group Net Position</p>
                    <p
                      className={`text-2xl font-bold font-mono tabular-nums mt-2 ${data.totals.netPosition >= 0 ? "text-success-soft-foreground" : "text-destructive-soft-foreground"}`}
                    >
                      {formatAmount(data.totals.netPosition)}
                    </p>
                  </div>
                  <div className="h-10 w-10 rounded-xl bg-primary/10 text-primary flex items-center justify-center">
                    <Scale className="h-5 w-5" />
                  </div>
                </div>
              </CardContent>
            </Card>
          </div>

          <GroupCompanyOverview data={data} formatAmount={formatAmount} />

          <div className="rounded-xl border border-blue-500/20 bg-blue-500/4 px-4 py-3 flex items-start gap-3 text-sm">
            <Info className="h-4 w-4 text-blue-600 dark:text-blue-400 mt-0.5 shrink-0" />
            <div>
              <p className="font-medium">Intercompany treatment</p>
              <p className="text-muted-foreground text-xs mt-0.5">{data.intercompany.note}</p>
            </div>
          </div>

          <div className="space-y-4">
            <div>
              <h3 className="text-lg font-semibold">Company Breakdown</h3>
              <p className="text-sm text-muted-foreground">
                Each company is loaded from its own Net Position data, regardless of which company is currently
                selected.
              </p>
            </div>
            {data.companies.map((company) => (
              <CompanyCard key={company.companyId} company={company} formatAmount={formatAmount} />
            ))}
          </div>
        </>
      )}
    </div>
  );
}

function GroupViewingExport({ data }: { data: GroupNetPositionData }) {
  const projection = useUsdReportProjection();
  if (projection.currencyCode === "USD") return null;
  return (
    <RowsExportMenu
      title={"Group net position — " + projection.currencyCode + " display summary"}
      rows={data.companies}
      columns={[
        { header: "Company", value: (row) => row.companyName },
        { header: "What We Have", value: (row) => projection.amount(row.forUsTotal), type: "money" },
        { header: "What We Owe", value: (row) => projection.amount(row.onUsTotal), type: "money" },
        { header: "Net Position", value: (row) => projection.amount(row.netPosition), type: "money" },
      ]}
      footer={[
        "GROUP TOTAL",
        projection.amount(data.totals.forUsTotal),
        projection.amount(data.totals.onUsTotal),
        projection.amount(data.totals.netPosition),
      ]}
      currencyCode={projection.currencyCode}
      resource="erp.analytics"
    />
  );
}

function GroupCompanyOverview({
  data,
  formatAmount,
}: {
  data: GroupNetPositionData;
  formatAmount: (amount: number) => string;
}) {
  return (
    <Card>
      <CardHeader className="pb-3">
        <div className="flex items-start justify-between gap-3 flex-wrap">
          <div>
            <CardTitle className="text-base">Company Overview</CardTitle>
            <p className="text-xs text-muted-foreground mt-1">
              {data.companyCount} companies included · as of {data.asOfDate}
            </p>
          </div>
          <Badge variant="outline">Group total: {formatAmount(data.totals.netPosition)}</Badge>
        </div>
      </CardHeader>
      <CardContent className="pt-0 overflow-x-auto">
        <MobileCardsTable className="w-full min-w-[720px] text-sm">
          <thead>
            <tr className="border-b text-start text-xs text-muted-foreground">
              <th className="py-2 pe-4 font-medium">Company</th>
              <th className="py-2 px-3 text-end font-medium">What We Have</th>
              <th className="py-2 px-3 text-end font-medium">What We Owe</th>
              <th className="py-2 ps-3 text-end font-medium">Net Position</th>
            </tr>
          </thead>
          <tbody>
            {data.companies.map((company) => (
              <tr key={company.companyId} className="border-b border-border/50 last:border-0">
                <td className="py-3 pe-4">
                  <div className="font-medium">{company.companyName}</div>
                  <div className="text-xs text-muted-foreground">{company.companyCode}</div>
                </td>
                <td className="py-3 px-3 text-end font-mono tabular-nums text-success-soft-foreground">
                  {formatAmount(company.forUsTotal)}
                </td>
                <td className="py-3 px-3 text-end font-mono tabular-nums text-destructive-soft-foreground">
                  {formatAmount(company.onUsTotal)}
                </td>
                <td
                  className={`py-3 ps-3 text-end font-mono tabular-nums font-semibold ${company.netPosition >= 0 ? "text-success-soft-foreground" : "text-destructive-soft-foreground"}`}
                >
                  {formatAmount(company.netPosition)}
                </td>
              </tr>
            ))}
            <tr className="bg-muted/30 font-semibold">
              <td className="py-3 pe-4">GROUP TOTAL</td>
              <td className="py-3 px-3 text-end font-mono tabular-nums">{formatAmount(data.totals.forUsTotal)}</td>
              <td className="py-3 px-3 text-end font-mono tabular-nums">{formatAmount(data.totals.onUsTotal)}</td>
              <td className="py-3 ps-3 text-end font-mono tabular-nums">{formatAmount(data.totals.netPosition)}</td>
            </tr>
          </tbody>
        </MobileCardsTable>
      </CardContent>
    </Card>
  );
}
