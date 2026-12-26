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
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { settingsSystemCatalog } from "@/i18n/catalog/settings-system";

/** Shown while the figures load. */
function NetPositionSkeleton() {
  return (
    <div className="space-y-4">
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        {[0, 1, 2].map((key) => (
          <Skeleton key={key} className="h-32 rounded-xl" />
        ))}
      </div>
      <Skeleton className="h-72 rounded-xl" />
    </div>
  );
}

export function GroupNetPositionPage({ onBack }: { onBack: () => void }) {
  const { t, tNode } = useModuleTranslation(settingsSystemCatalog);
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
        title: t("settings-system.exportFailed"),
        description: error instanceof Error ? error.message : t("settings-system.pleaseTryAgain"),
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
          <Button variant="outline" size="icon" onClick={onBack} aria-label={t("settings-system.backToSystemTools")}>
            <ArrowLeft className="h-4 w-4 rtl:-scale-x-100" />
          </Button>
          <div>
            <div className="flex items-center gap-2 flex-wrap">
              <SectionHeading>{t("settings-system.groupNetPosition")}</SectionHeading>
              <Badge variant="secondary">{t("settings-system.erpOnly")}</Badge>
            </div>
            <p className="text-sm text-muted-foreground mt-1">
              {tNode("settings-system.combinedWhatWeHave", { currencyCode: projection.currencyCode })}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-end gap-2">
          <AsOfDateField value={asOfDate} onChange={setAsOfDate} />
          <Button variant="outline" onClick={() => setRefreshGeneration((value) => value + 1)} disabled={isFetching}>
            <RefreshCw className={`h-4 w-4 me-2 ${isFetching ? "animate-spin" : ""}`} /> {t("settings-system.refresh")}
          </Button>
          <div className="flex flex-col gap-1">
            <ExportButton kind="excel" busy={exporting} onClick={voidAsync(exportExcel)} disabled={!data} />
            <span className="text-[11px] text-muted-foreground text-center">
              {t("settings-system.originalUsdWorkbook")}
            </span>
          </div>
          {data && <GroupViewingExport data={data} />}
        </div>
      </div>

      {isLoading ? (
        <NetPositionSkeleton />
      ) : error || !data ? (
        <Card>
          <CardContent className="py-10 text-center">
            <p className="font-medium">{t("settings-system.groupNetPositionCould")}</p>
            <p className="text-sm text-muted-foreground mt-1">
              {error instanceof Error ? error.message : t("settings-system.unknownError")}
            </p>
            <Button className="mt-4" variant="outline" onClick={voidAsync(() => refetch())}>
              {t("settings-system.tryAgain")}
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
                    <p className="text-xs uppercase tracking-wide text-muted-foreground">
                      {t("settings-system.totalWhatWeHave")}
                    </p>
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
                    <p className="text-xs uppercase tracking-wide text-muted-foreground">
                      {t("settings-system.totalWhatWeOwe")}
                    </p>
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
                    <p className="text-xs uppercase tracking-wide text-muted-foreground">
                      {t("settings-system.groupNetPosition")}
                    </p>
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
              <p className="font-medium">{t("settings-system.intercompanyTreatment")}</p>
              <p className="text-muted-foreground text-xs mt-0.5">{data.intercompany.note}</p>
            </div>
          </div>

          <div className="space-y-4">
            <div>
              <h3 className="text-lg font-semibold">{t("settings-system.companyBreakdown")}</h3>
              <p className="text-sm text-muted-foreground">{t("settings-system.eachCompanyIsLoaded")}</p>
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

function AsOfDateField({ value, onChange }: { value: string; onChange: (date: string) => void }) {
  const { t } = useModuleTranslation(settingsSystemCatalog);
  return (
    <div className="space-y-1">
      <label
        htmlFor="group-net-position-date"
        className="text-xs font-medium text-muted-foreground flex items-center gap-1.5"
      >
        <CalendarDays className="h-3.5 w-3.5" /> {t("settings-system.asOfDate")}
      </label>
      <BrowseDateNavigation value={value} onChange={onChange} scopeKey="group-net-position" max={todayStr()}>
        <Input
          type="date"
          value={value}
          max={todayStr()}
          onChange={(event) => onChange(event.target.value || todayStr())}
          className="w-full sm:w-[170px]"
          id="group-net-position-date"
          data-testid="input-group-net-position-date"
        />
      </BrowseDateNavigation>
    </div>
  );
}

function GroupViewingExport({ data }: { data: GroupNetPositionData }) {
  const { t } = useModuleTranslation(settingsSystemCatalog);
  const projection = useUsdReportProjection();
  if (projection.currencyCode === "USD") return null;
  return (
    <RowsExportMenu
      title={t("settings-system.groupSummaryTitle", { currency: projection.currencyCode })}
      rows={data.companies}
      columns={[
        { header: t("settings-system.company"), value: (row) => row.companyName },
        { header: t("settings-system.whatWeHave"), value: (row) => projection.amount(row.forUsTotal), type: "money" },
        { header: t("settings-system.whatWeOwe"), value: (row) => projection.amount(row.onUsTotal), type: "money" },
        { header: t("settings-system.netPosition"), value: (row) => projection.amount(row.netPosition), type: "money" },
      ]}
      footer={[
        t("settings-system.groupTotal2"),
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
  const { t, tNode } = useModuleTranslation(settingsSystemCatalog);
  return (
    <Card>
      <CardHeader className="pb-3">
        <div className="flex items-start justify-between gap-3 flex-wrap">
          <div>
            <CardTitle className="text-base">{t("settings-system.companyOverview")}</CardTitle>
            <p className="text-xs text-muted-foreground mt-1">
              {tNode("settings-system.companiesIncludedAsOf", {
                companyCount: data.companyCount,
                asOfDate: data.asOfDate,
              })}
            </p>
          </div>
          <Badge variant="outline">
            {tNode("settings-system.groupTotal", { netPosition: formatAmount(data.totals.netPosition) })}
          </Badge>
        </div>
      </CardHeader>
      <CardContent className="pt-0 overflow-x-auto">
        <MobileCardsTable className="w-full min-w-[720px] text-sm">
          <thead>
            <tr className="border-b text-start text-xs text-muted-foreground">
              <th className="py-2 pe-4 font-medium">{t("settings-system.company")}</th>
              <th className="py-2 px-3 text-end font-medium">{t("settings-system.whatWeHave")}</th>
              <th className="py-2 px-3 text-end font-medium">{t("settings-system.whatWeOwe")}</th>
              <th className="py-2 ps-3 text-end font-medium">{t("settings-system.netPosition")}</th>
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
              <td className="py-3 pe-4">{t("settings-system.groupTotal2")}</td>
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
