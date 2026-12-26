import { uiLabel } from "@/i18n/catalog/erp-interface-labels";
import { DataTable } from "@/components/ui/data-table";

// Extracted from ./UnifiedAccountingDashboard.tsx to keep that module under the source-size cap.
import { useState } from "react";
import { useHubQueryState } from "@/hooks/use-hub-query-state";
import { useQuery } from "@tanstack/react-query";
import { useLocation } from "wouter";
import { useCompany } from "@/contexts/CompanyContext";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Label } from "@/components/ui/label";
import { ExportButton } from "@/components/export/ReportExportMenu";
import { downloadBlob } from "@/lib/downloadBlob";
import { exportFileName } from "@/lib/exportFile";
import { ReportPeriodFilter } from "@/components/ui/report-period-filter";
import { type PeriodPreset } from "@/components/ui/period-filter";
import { EmptyState } from "@/components/ui/page-state";
import { money, read, type Dashboard, type Line } from "./UnifiedAccountingDashboardTypes";
import { voidAsync } from "@/lib/voidAsync";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { unifiedAccountingDashboardCatalog } from "@/i18n/catalog/unified-accounting-dashboard";

export function Details({ title, rows }: { title: string; rows: Line[] }) {
  const { t: mt } = useModuleTranslation(unifiedAccountingDashboardCatalog);
  return (
    <div className="space-y-2">
      <h3 className="font-semibold">{title}</h3>
      <p className="text-xs text-muted-foreground">{mt("unified-accounting-dashboard.upTo8Largest")}</p>
      <div className="overflow-x-auto">
        <DataTable
          columns={[
            {
              id: "account",
              header: uiLabel("account"),
              headerClassName: "p-2",
              className: "p-2",
              cell: (line) => (
                <>
                  {line.code ? line.code + " · " : ""}
                  {line.name}
                  {line.openingSideAssumed && (
                    <span className="text-xs text-muted-foreground">
                      {" "}
                      {mt("unified-accounting-dashboard.openingSideAssumed")}
                    </span>
                  )}
                </>
              ),
            },
            {
              id: "source",
              header: uiLabel("source"),
              headerClassName: "p-2",
              className: "p-2",
              cell: (line) => line.kind,
            },
            {
              id: "bookedUsd",
              header: mt("unified-accounting-dashboard.bookedUsd"),
              numeric: true,
              headerClassName: "p-2",
              className: "p-2",
              cell: (line) => money(line.amountUsd),
            },
          ]}
          rows={rows}
          rowKey={(line, i) => line.kind + ":" + line.id + ":" + i}
          rowProps={() => ({ className: "border-b" })}
        />
      </div>
      {rows.length === 0 && <EmptyState title={mt("unified-accounting-dashboard.noBookedAmountsIn")} />}
    </div>
  );
}

export function useUnifiedAccountingDashboardState() {
  const { t: mt } = useModuleTranslation(unifiedAccountingDashboardCatalog);
  const [path, go] = useLocation();
  const { selectedCompany } = useCompany(),
    companyId = selectedCompany?.id;
  const prefix = path.startsWith("/factory/") ? "/factory" : path.startsWith("/properties/") ? "/properties" : "";
  const [fromDate, setFromDate] = useState("");
  const [asOfDate, setAsOfDate] = useState("");
  const [showOperations, setShowOperations] = useState(false);
  const [tab, setTab] = useHubQueryState({
    key: "tab",
    allowedValues: ["position", "profit", "budgets", "stock", "controls"] as const,
    defaultValue: "position",
  });
  const params = new URLSearchParams({
    valuationBasis: "cost",
    includeOperational: String(showOperations),
  });
  if (fromDate) params.set("fromDate", fromDate);
  if (asOfDate) params.set("asOfDate", asOfDate);
  const data = useQuery<Dashboard>({
    queryKey: ["/api/accounting/unified-dashboard", companyId, fromDate, asOfDate, showOperations],
    queryFn: () => read("/api/accounting/unified-dashboard?" + params.toString()),
    enabled: !!companyId,
    retry: false,
  });
  // Never render a response for a different company or book basis, including
  // when a session company switches while a previous request is in flight.
  const x =
    data.data?.companyId === Number(companyId) &&
    data.data.currency === "USD" &&
    data.data.presentation === "STANDALONE_BOOKED_NOT_GROUP_CONSOLIDATED"
      ? data.data
      : undefined;
  const nav = (url: string) => go(prefix + url);
  const csv = () => {
    if (!x || data.isError) return;
    const rows: string[][] = [
      ["PROVISIONAL UNIFIED ACCOUNTING NET POSITION"],
      [mt("unified-accounting-dashboard.company"), String(x.companyId)],
      [mt("unified-accounting-dashboard.periodBegins"), x.fromDate],
      [mt("unified-accounting-dashboard.asOf"), x.asOfDate],
      [mt("unified-accounting-dashboard.currency"), "USD"],
      [mt("unified-accounting-dashboard.basis"), "POSTED_HISTORICAL_BASE"],
      [mt("unified-accounting-dashboard.bookedAssets"), x.financialPosition.assetsUsd],
      [mt("unified-accounting-dashboard.bookedLiabilities"), x.financialPosition.liabilitiesUsd],
      [mt("unified-accounting-dashboard.bookedNetAssets"), x.financialPosition.netAssetsUsd],
      [mt("unified-accounting-dashboard.equityInclUnclosedEarnings"), x.financialPosition.equityIncludingEarningsUsd],
      [
        mt("unified-accounting-dashboard.assetsLessLiabilitiesAnd"),
        x.financialPosition.reportedBalanceSheetDifferenceUsd,
      ],
      [mt("unified-accounting-dashboard.unclassifiedAccountNetBalance"), x.financialPosition.unclassifiedUsd],
      [mt("unified-accounting-dashboard.ledgerResidualAfterUnclassifie"), x.financialPosition.unexplainedDifferenceUsd],
      [mt("unified-accounting-dashboard.salesRevenue"), x.performance.salesRevenueUsd],
      [mt("unified-accounting-dashboard.costOfSales"), x.performance.costOfSalesUsd],
      [mt("unified-accounting-dashboard.grossProfit"), x.performance.grossProfitUsd],
      [mt("unified-accounting-dashboard.otherIncome"), x.performance.otherIncomeUsd],
      [mt("unified-accounting-dashboard.operatingExpenses"), x.performance.operatingExpensesUsd],
      [mt("unified-accounting-dashboard.netProfit"), x.performance.netProfitUsd],
      [mt("unified-accounting-dashboard.erpOperationalCostSeparate"), x.operations.erpStock?.costUsd ?? "NOT_LOADED"],
      [mt("unified-accounting-dashboard.erpOperationalCostDate"), x.operations.erpStock?.asOfBasis ?? "NOT_LOADED"],
      [
        mt("unified-accounting-dashboard.erpUnattributedHistoricalMovem"),
        x.operations.erpStock?.unitemizedMovementValueUsd ?? "NOT_LOADED",
      ],
      [
        mt("unified-accounting-dashboard.factoryOperationalCostCurrent"),
        x.operations.factoryStock?.totalUsd ?? "NOT_LOADED",
      ],
      [mt("unified-accounting-dashboard.combinedErpAndFactory"), x.operations.managementCostCandidateUsd ?? "WITHHELD"],
      [mt("unified-accounting-dashboard.combinedMemorandumDateComplete"), x.operations.managementCostCandidateBasis],
      [mt("unified-accounting-dashboard.operationalCostAddedTo"), "NO"],
      [mt("unified-accounting-dashboard.valuation"), mt("unified-accounting-dashboard.sellingValueNotIncluded")],
      [mt("unified-accounting-dashboard.controlStatus"), "PROVISIONAL - NOT CERTIFIED"],
    ];
    const contents = rows.map((row) => csvLine(row)).join("\r\n");
    downloadBlob(
      new Blob(["\ufeff", contents], { type: "text/csv;charset=utf-8" }),
      exportFileName(`unified accounting ${x.companyId}`, "csv", { from: x.fromDate, to: x.asOfDate })
    );
  };
  return {
    asOfDate,
    csv,
    data,
    fromDate,
    go,
    nav,
    prefix,
    selectedCompany,
    setAsOfDate,
    setFromDate,
    setShowOperations,
    setTab,
    showOperations,
    tab,
    x,
  };
}

function csvLine(row: string[]): string {
  return row
    .map((v) => {
      const t = String(v),
        isNumeric = /^-?\d+(\.\d+)?$/.test(t);
      const safe = /^[=+@]/.test(t) || (t.startsWith("-") && !isNumeric) ? "'" + t : t;
      return '"' + safe.replaceAll('"', '""') + '"';
    })
    .join(",");
}

export function UnifiedAccountingDashboardCardSection({
  asOfDate,
  csv,
  data,
  fromDate,
  setAsOfDate,
  setFromDate,
  setShowOperations,
  showOperations,
  x,
}: Pick<
  ReturnType<typeof useUnifiedAccountingDashboardState>,
  | "asOfDate"
  | "csv"
  | "data"
  | "fromDate"
  | "setAsOfDate"
  | "setFromDate"
  | "setShowOperations"
  | "showOperations"
  | "x"
>) {
  const { t: mt } = useModuleTranslation(unifiedAccountingDashboardCatalog);
  const [periodPreset, setPeriodPreset] = useState<PeriodPreset>(fromDate || asOfDate ? "custom" : "all_time");
  return (
    <Card>
      <CardContent className="pt-5 space-y-3">
        <div className="flex flex-wrap gap-3 items-end">
          <ReportPeriodFilter
            allTimeLabel={mt("unified-accounting-dashboard.defaultPeriod")}
            value={{ fromDate, toDate: asOfDate, preset: periodPreset }}
            onChange={(value) => {
              setPeriodPreset(value.preset);
              setFromDate(value.fromDate);
              setAsOfDate(value.toDate);
            }}
          />
          <Button variant="outline" disabled={data.isFetching} onClick={voidAsync(() => data.refetch())}>
            {uiLabel("refresh")}
          </Button>
          <ExportButton kind="csv" disabled={!x || data.isError} onClick={csv} />
        </div>
        <div className="flex flex-nowrap items-start gap-2">
          <Checkbox
            id="dashboard-stock-comparison"
            className="mt-0.5"
            checked={showOperations}
            onCheckedChange={(checked) => setShowOperations(checked === true)}
          />
          <Label htmlFor="dashboard-stock-comparison" className="leading-5">
            {mt("unified-accounting-dashboard.loadCostValuedErp")}
          </Label>
        </div>
        <p className="text-xs text-muted-foreground">
          {mt("unified-accounting-dashboard.operationsAreLoadedSeparately")}
        </p>
      </CardContent>
    </Card>
  );
}
