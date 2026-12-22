import { MapPin, Globe, Eye } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardHeader, CardTitle } from "@/components/ui/card";
import { ReportPeriodFilter } from "@/components/ui/report-period-filter";
import { Skeleton } from "@/components/ui/skeleton";
import { PageHeader } from "@/components/PageHeader";
import { RowsExportMenu, type RowsExportColumn } from "@/components/export/RowsExportMenu";
import type { AuthMe } from "@shared/apiTypes";
import { toSafeNumber, useLocationMonthlySummaryState, type MonthlyData } from "./useLocationMonthlySummaryState";
import { LocationMonthlySummaryCardContentSection } from "./LocationMonthlySummaryCardContentSection";
import { ErrorState } from "@/components/ui/page-state";
import { LocationMonthlySummaryTotals } from "./LocationMonthlySummaryTotals";
import { LocationMonthlySummaryTransactionsDialog } from "./LocationMonthlySummaryTransactionsDialog";
import { StockMovementMonthlyFilters } from "./StockMovementMonthlyFilters";

const blankZero = (value: unknown) => toSafeNumber(value) || null;
const exportGroups = [
  ["Opening", "opening"],
  ["Stock In", "inward"],
  ["Stock Out", "outward"],
  ["Closing", "closing"],
] as const;

export function buildLocationMonthlyExportColumns(posUser: boolean): RowsExportColumn<MonthlyData>[] {
  return [
    { header: "Month", value: (month) => month.monthName },
    ...exportGroups.flatMap(([label, key]): RowsExportColumn<MonthlyData>[] => [
      {
        header: key === "outward" ? "Stock Out Sold Qty" : `${label} Qty`,
        value: (month) => blankZero(month[`${key}Qty`]),
        type: "number",
      },
      ...(posUser
        ? []
        : [
            {
              header: key === "outward" ? "Stock Out Selling Price" : `${label} Rate`,
              value: (month: MonthlyData) => blankZero(month[`${key}Rate`]),
              type: "number" as const,
            },
            {
              header: key === "outward" ? "Stock Out Sales Value" : `${label} Value`,
              value: (month: MonthlyData) => blankZero(month[`${key}Value`]),
              type: "number" as const,
            },
          ]),
    ]),
  ];
}

export default function LocationMonthlySummary(props: { posUser?: AuthMe }) {
  const {
    refetch,
    isError,
    data,
    detailData,
    detailDirection,
    detailLoading,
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
        <ErrorState onAction={() => void refetch()} actionLabel="Try again" />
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
  const renderRowsExportMenu = () => <PageHeader
        title={isAllLocationsMode ? "Item Monthly Summary" : "Stock Movement"}
        onBack={handleBack}
        meta={
          data?.stockItem && (
            <div className="flex items-center gap-2 text-sm text-muted-foreground" data-testid="text-item-location">
              <span className="font-medium">{data.stockItem.name}</span>
              <span className="text-muted-foreground/50">({data.stockItem.code})</span>
              <span>•</span>
              {isAllLocationsMode ? (
                <>
                  <Globe className="h-3.5 w-3.5" />
                  <span>All Locations</span>
                </>
              ) : (
                <>
                  <MapPin className="h-3.5 w-3.5" />
                  <span>{data.location?.name || "Unknown"}</span>
                </>
              )}
            </div>
          )
        }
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
                const parsed = periodFilter.fromDate ? new Date(periodFilter.fromDate) : new Date();
                const year = Number.isNaN(parsed.getTime()) ? new Date().getFullYear() : parsed.getFullYear();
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
          {showAllMonths ? "Hide empty months" : "Show all months"}
        </Button>
        <ReportPeriodFilter
          jumpMode="day"
          value={periodFilter}
          onChange={setPeriodFilter}
          data-testid="period-filter"
        />
        <RowsExportMenu
          title={`${data?.stockItem?.name ?? "Stock Item"} ${isAllLocationsMode ? "All Locations" : (data?.location?.name ?? "")} Monthly Summary`}
          sheetName="Monthly Summary"
          rows={visibleRows}
          columns={exportColumns}
          footer={exportFooter}
          resource="erp.inventory"
          period={{ from: periodFilter.fromDate, to: periodFilter.toDate }}
        />
      </PageHeader>;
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
            Monthly Stock Movement
            <span className="ms-2 text-sm font-normal text-muted-foreground">({uom})</span>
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
        <p className="text-xs text-muted-foreground text-center">
          Click any month row to see voucher detail · Click Qty In/Out to drill into transactions
        </p>
      )}

      {/* ── Drill-down detail dialog ── */}
      <LocationMonthlySummaryTransactionsDialog
        detailOpen={detailOpen}
        setDetailOpen={setDetailOpen}
        detailDirection={detailDirection}
        detailMonthName={detailMonthName}
        detailYear={detailYear}
        data={data}
        detailLoading={detailLoading}
        detailData={detailData}
        mobileCardsSecondary={mobileCardsSecondary}
        formatAmount={formatAmount}
      />
    </div>
  );
}
