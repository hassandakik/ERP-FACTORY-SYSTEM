import { MapPin, Globe, Eye } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardHeader, CardTitle } from "@/components/ui/card";
import { ReportPeriodFilter } from "@/components/ui/report-period-filter";
import { Skeleton } from "@/components/ui/skeleton";
import { PageHeader } from "@/components/PageHeader";
import { RowsExportMenu, type RowsExportColumn } from "@/components/export/RowsExportMenu";
import type { AuthMe } from "@shared/apiTypes";
import {
  toSafeNumber,
  useLocationMonthlySummaryState,
  type MonthlyData,
  periodYear,
} from "./useLocationMonthlySummaryState";
import { LocationMonthlySummaryCardContentSection } from "./LocationMonthlySummaryCardContentSection";
import { ErrorState } from "@/components/ui/page-state";
import { LocationMonthlySummaryTotals } from "./LocationMonthlySummaryTotals";
import { LocationMonthlySummaryTransactionsDialog } from "./LocationMonthlySummaryTransactionsDialog";
import { StockMovementMonthlyFilters } from "./StockMovementMonthlyFilters";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { monthlySummaryCatalog, monthlySummaryText } from "@/i18n/catalog/monthly-summary";

const blankZero = (value: unknown) => toSafeNumber(value) || null;
const exportGroups = [
  ["opening", "opening"],
  ["stockIn", "inward"],
  ["stockOut", "outward"],
  ["closing", "closing"],
] as const;

export function buildLocationMonthlyExportColumns(posUser: boolean): RowsExportColumn<MonthlyData>[] {
  return [
    { header: monthlySummaryText("monthly-summary.month"), value: (month) => month.monthName },
    ...exportGroups.flatMap(([label, key]): RowsExportColumn<MonthlyData>[] => [
      {
        header:
          key === "outward"
            ? monthlySummaryText("monthly-summary.stockOutSoldQty")
            : monthlySummaryText(`monthly-summary.${label}Qty`),
        value: (month) => blankZero(month[`${key}Qty`]),
        type: "number",
      },
      ...(posUser
        ? []
        : [
            {
              header:
                key === "outward"
                  ? monthlySummaryText("monthly-summary.stockOutSellingPrice")
                  : monthlySummaryText(`monthly-summary.${label}Rate`),
              value: (month: MonthlyData) => blankZero(month[`${key}Rate`]),
              type: "number" as const,
            },
            {
              header:
                key === "outward"
                  ? monthlySummaryText("monthly-summary.stockOutSalesValue")
                  : monthlySummaryText(`monthly-summary.${label}Value`),
              value: (month: MonthlyData) => blankZero(month[`${key}Value`]),
              type: "number" as const,
            },
          ]),
    ]),
  ];
}

export default function LocationMonthlySummary(props: { posUser?: AuthMe }) {
  const { t, tNode } = useModuleTranslation(monthlySummaryCatalog);
  const {
    refetch,
    isError,
    data,
    detailDirection,
    detailQuery,
    detailMonthName,
    detailOpen,
    detailYear,
    fmtQty,
    fmtRate,
    fmtVal,
    formatAmount,
    handleBack,
    handleMonthClick,
    isAllLocationsMode,
    isLoading,
    mobileCards,
    mobileCardsSecondary,
    periodFilter,
    posUser,
    selectedRowIndex,
    setDetailDirection,
    setDetailMonth,
    setDetailMonthName,
    setDetailOpen,
    setDetailYear,
    setPeriodFilter,
    setShowAllMonths,
    showAllMonths,
    tableScrollContainer,
    visibleRows,
    tableRows,
    movementHeaders,
    setMovementHeaders,
  } = useLocationMonthlySummaryState(props);

  if (isLoading) {
    return (
      <div className="w-full min-w-0 max-w-full p-6 space-y-4">
        <Skeleton className="h-8 w-64" />
        <Skeleton className="h-[400px] w-full" />
      </div>
    );
  }

  if (isError && !data) {
    return (
      <div className="w-full min-w-0 max-w-full p-0 sm:p-6">
        <ErrorState onAction={() => void refetch()} actionLabel={t("monthly-summary.tryAgain")} />
      </div>
    );
  }

  const uom = data?.stockItem?.uom || "Units";
  const exportColumns = buildLocationMonthlyExportColumns(Boolean(posUser));
  const exportFooter = data?.grandTotal
    ? [
        "Total",
        ...exportGroups.flatMap(([, key]) => [
          blankZero(data.grandTotal[`${key}Qty`]),
          ...(posUser ? [] : [blankZero(data.grandTotal[`${key}Rate`]), blankZero(data.grandTotal[`${key}Value`])]),
        ]),
      ]
    : undefined;
  const renderRowsExportMenu = () => (
    <PageHeader
      title={isAllLocationsMode ? t("monthly-summary.itemMonthlySummary") : t("monthly-summary.stockMovement")}
      onBack={handleBack}
      meta={data?.stockItem && <ItemAndLocation data={data} isAllLocationsMode={isAllLocationsMode} />}
    >
      <Button
        variant={showAllMonths ? "default" : "outline"}
        size="sm"
        data-remote-control-safe="true"
        data-remote-control-action="toggle-view"
        onClick={() => {
          setShowAllMonths((v) => {
            const next = !v;
            // "Show all months" should genuinely show the full 12-month year, even if
            // a narrower custom range (e.g. a single month) is currently selected —
            // otherwise the toggle flips but the table still only has the months that
            // were already fetched, which looks like the button does nothing.
            if (next) {
              const year = periodYear(periodFilter.fromDate);
              const fullYear = {
                fromDate: `${year}-01-01`,
                toDate: `${year}-12-31`,
                preset: "custom" as const,
              };
              if (periodFilter.fromDate !== fullYear.fromDate || periodFilter.toDate !== fullYear.toDate) {
                setPeriodFilter(fullYear);
              }
            }
            return next;
          });
        }}
        data-testid="button-show-all-months"
      >
        <Eye className="h-4 w-4 me-1.5" />
        {showAllMonths ? t("monthly-summary.hideEmptyMonths") : t("monthly-summary.showAllMonths")}
      </Button>
      <div data-phone-primary>
        <ReportPeriodFilter
          jumpMode="day"
          value={periodFilter}
          onChange={setPeriodFilter}
          data-testid="period-filter"
        />
      </div>
      <RowsExportMenu
        title={t("monthly-summary.monthlySummary", {
          name: data?.stockItem?.name ?? t("monthly-summary.stockItem"),
          value: isAllLocationsMode ? t("monthly-summary.allLocations") : (data?.location?.name ?? ""),
        })}
        sheetName={t("monthly-summary.monthlySummary2")}
        rows={visibleRows}
        columns={exportColumns}
        footer={exportFooter}
        resource="erp.inventory"
        period={{ from: periodFilter.fromDate, to: periodFilter.toDate }}
      />
    </PageHeader>
  );
  return (
    <div className="w-full min-w-0 max-w-full space-y-4 p-0 sm:p-6">
      {/* Header */}
      {renderRowsExportMenu()}

      {/* KPI Summary Cards */}
      {data?.grandTotal && (
        <LocationMonthlySummaryTotals
          fmtQty={fmtQty}
          data={data}
          uom={uom}
          posUser={posUser}
          fmtVal={fmtVal}
          fmtRate={fmtRate}
        />
      )}

      {/* Tally-style Stock Movement Table */}
      <Card className="overflow-hidden flex flex-col">
        <CardHeader className="pb-2 shrink-0">
          <CardTitle className="text-base">
            {tNode("monthly-summary.monthlyStockMovement", {
              uom: <span className="ms-2 text-sm font-normal text-muted-foreground">({uom})</span>,
            })}
          </CardTitle>
          <StockMovementMonthlyFilters
            rows={visibleRows}
            encoded={movementHeaders}
            setEncoded={setMovementHeaders}
            hideMoney={Boolean(posUser)}
            scope="location-monthly"
          />
        </CardHeader>
        <LocationMonthlySummaryCardContentSection
          data={data}
          fmtQty={fmtQty}
          fmtRate={fmtRate}
          fmtVal={fmtVal}
          handleMonthClick={handleMonthClick}
          isAllLocationsMode={isAllLocationsMode}
          mobileCards={mobileCards}
          periodFilter={periodFilter}
          posUser={posUser}
          selectedRowIndex={selectedRowIndex}
          setDetailDirection={setDetailDirection}
          setDetailMonth={setDetailMonth}
          setDetailMonthName={setDetailMonthName}
          setDetailOpen={setDetailOpen}
          setDetailYear={setDetailYear}
          tableScrollContainer={tableScrollContainer}
          visibleRows={tableRows}
        />
      </Card>

      {/* Legend */}
      {!isAllLocationsMode && (
        <p className="text-xs text-muted-foreground text-center">{t("monthly-summary.clickAnyMonthRow")}</p>
      )}

      {/* ── Drill-down detail dialog ── */}
      <LocationMonthlySummaryTransactionsDialog
        detailOpen={detailOpen}
        setDetailOpen={setDetailOpen}
        detailDirection={detailDirection}
        detailMonthName={detailMonthName}
        detailYear={detailYear}
        data={data}
        detailQuery={detailQuery}
        mobileCardsSecondary={mobileCardsSecondary}
        formatAmount={formatAmount}
      />
    </div>
  );
}

function ItemAndLocation({
  data,
  isAllLocationsMode,
}: {
  data: NonNullable<ReturnType<typeof useLocationMonthlySummaryState>["data"]>;
  isAllLocationsMode: boolean;
}) {
  const { t } = useModuleTranslation(monthlySummaryCatalog);
  return (
    <div className="flex items-center gap-2 text-sm text-muted-foreground" data-testid="text-item-location">
      <span className="font-medium">{data.stockItem.name}</span>
      <span className="text-muted-foreground/50">({data.stockItem.code})</span>
      <span>•</span>
      {isAllLocationsMode ? (
        <>
          <Globe className="h-3.5 w-3.5" />
          <span>{t("monthly-summary.allLocations")}</span>
        </>
      ) : (
        <>
          <MapPin className="h-3.5 w-3.5" />
          <span>{data.location?.name || t("monthly-summary.unknown")}</span>
        </>
      )}
    </div>
  );
}
