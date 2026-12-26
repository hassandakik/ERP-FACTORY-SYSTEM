import { ArrowLeftRight, BarChart3, Check, GitCompare, RefreshCw } from "lucide-react";

import { PageHeader } from "@/components/PageHeader";
import { Button } from "@/components/ui/button";
import { ReportPeriodFilter } from "@/components/ui/report-period-filter";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import {
  useStockInSalesReportComparisonState,
  type GroupingType,
  type LocationOption,
  type StockGroupOption,
} from "./useStockInSalesReportComparisonState";
import { StockInSalesReportComparisonSection } from "./StockInSalesReportComparisonSection";
import { StockInSalesReportComparisonExport } from "./StockInSalesReportComparisonExport";
import { SearchField } from "@/components/ui/search-field";
import { voidAsync } from "@/lib/voidAsync";
import { GroupMultiSelect } from "./GroupMultiSelect";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { stockInSalesReportCatalog, StockInSalesReportMessage } from "@/i18n/catalog/stock-in-sales-report";

function SidePanel({
  title,
  locationId,
  onLocationChange,
  groupIds,
  onGroupsChange,
  locations,
  groups,
  side,
}: {
  title: string;
  locationId: string;
  onLocationChange: (value: string) => void;
  groupIds: string[];
  onGroupsChange: (ids: string[]) => void;
  locations: LocationOption[];
  groups: StockGroupOption[];
  side: "a" | "b";
}) {
  const { t } = useModuleTranslation(stockInSalesReportCatalog);
  return (
    <div className="space-y-4 rounded-xl border bg-card p-4">
      <div className="flex items-center gap-2">
        <div className="flex h-8 w-8 items-center justify-center rounded-full bg-primary/10 text-sm font-bold text-primary">
          {side.toUpperCase()}
        </div>
        <div>
          <p className="font-semibold">{title}</p>
          <p className="text-xs text-muted-foreground">{t("stock-in-sales-report.oneLocationAndAny")}</p>
        </div>
      </div>
      <div className="space-y-2">
        <label className="text-xs font-medium text-muted-foreground">{t("stock-in-sales-report.location")}</label>
        <Select value={locationId} onValueChange={onLocationChange}>
          <SelectTrigger
            aria-label={t("stock-in-sales-report.sideLocation", { side: side.toUpperCase() })}
            data-testid={`select-comparison-location-${side}`}
          >
            <SelectValue placeholder={t("stock-in-sales-report.chooseALocation")} />
          </SelectTrigger>
          <SelectContent>
            {locations.map((location) => (
              <SelectItem key={location.id} value={String(location.id)}>
                {location.name}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>
      <div className="space-y-2">
        <label className="text-xs font-medium text-muted-foreground">{t("stock-in-sales-report.stockGroups")}</label>
        <GroupMultiSelect groups={groups} selectedIds={groupIds} onChange={onGroupsChange} side={side} />
      </div>
    </div>
  );
}

export default function StockInSalesReportComparison() {
  const { t, tNode } = useModuleTranslation(stockInSalesReportCatalog);
  const {
    clearComparison,
    data,
    error,
    formatMetric,
    formatPeriod,
    filterScope,
    grouping,
    isError,
    isFetching,
    isLoading,
    itemMetric,
    itemPage,
    itemRules,
    itemTotalPages,
    pagedItemRows,
    period,
    refetch,
    renderValue,
    search,
    selectedCompany,
    selectedItemMetric,
    setGrouping,
    setItemMetric,
    setItemPage,
    setPeriod,
    setSearch,
    setSideAGroupIds,
    setSideALocationId,
    setSideBGroupIds,
    setSideBLocationId,
    sideAGroupIds,
    sideALabel,
    sideALocationId,
    sideBGroupIds,
    sideBLabel,
    sideBLocationId,
    sortedGroups,
    sortedLocations,
    summary,
    swapSides,
  } = useStockInSalesReportComparisonState();

  const itemPagination = { itemPage, itemTotalPages, pagedItemRows, setItemPage };
  return (
    <div className="w-full min-w-0 max-w-full space-y-6 p-0 sm:p-6">
      <PageHeader
        title={t("stock-in-sales-report.stockSalesComparison")}
        subtitle={t("stock-in-sales-report.compareOneLocationAnd")}
        meta={
          <span>
            {tNode("stock-in-sales-report.differenceIsSideA", {
              value: selectedCompany?.name ? ` · ${selectedCompany.name}` : "",
            })}
          </span>
        }
      >
        <Button variant="outline" size="sm" onClick={clearComparison}>
          {t("stock-in-sales-report.clear")}
        </Button>
        <StockInSalesReportComparisonExport
          data={data}
          formatMetric={formatMetric}
          formatPeriod={formatPeriod}
          itemMetric={itemMetric}
          period={period}
          selectedItemMetric={selectedItemMetric}
          sideALabel={sideALabel}
          sideBLabel={sideBLabel}
          summary={summary}
        />
      </PageHeader>

      <div className="grid grid-cols-2 items-center gap-2 rounded-xl border bg-card p-2 sm:flex sm:flex-wrap sm:p-3 *:min-w-0">
        <ReportPeriodFilter value={period} onChange={setPeriod} data-testid="period-filter-stock-in-sales-comparison" />
        <GroupingSelect grouping={grouping} setGrouping={setGrouping} />
        <SearchField
          value={search}
          onValueChange={setSearch}
          placeholder={t("stock-in-sales-report.searchItemGroupLocation")}
          wrapperClassName="col-span-2 flex-1 sm:min-w-52 sm:max-w-sm"
        />
        {isFetching && !isLoading && <RefreshCw className="h-4 w-4 animate-spin text-muted-foreground" />}
      </div>

      <div className="grid gap-4 lg:grid-cols-[1fr_auto_1fr] lg:items-center">
        <SidePanel
          title={t("stock-in-sales-report.sideA")}
          locationId={sideALocationId}
          onLocationChange={setSideALocationId}
          groupIds={sideAGroupIds}
          onGroupsChange={setSideAGroupIds}
          locations={sortedLocations}
          groups={sortedGroups}
          side="a"
        />
        <Button
          variant="outline"
          size="icon"
          onClick={swapSides}
          disabled={!sideALocationId && !sideBLocationId}
          title={t("stock-in-sales-report.swapSides")}
        >
          <ArrowLeftRight className="h-4 w-4" />
        </Button>
        <SidePanel
          title={t("stock-in-sales-report.sideB")}
          locationId={sideBLocationId}
          onLocationChange={setSideBLocationId}
          groupIds={sideBGroupIds}
          onGroupsChange={setSideBGroupIds}
          locations={sortedLocations}
          groups={sortedGroups}
          side="b"
        />
      </div>

      {!sideALocationId || !sideBLocationId ? (
        renderStockInSalesReportComparisonDiv()
      ) : isError ? (
        <div className="flex flex-col items-center gap-3 rounded-xl border py-12 text-center">
          <BarChart3 className="h-8 w-8 text-destructive" />
          <div>
            <p className="font-medium">{t("stock-in-sales-report.unableToLoadThe")}</p>
            <p className="mt-1 text-sm text-muted-foreground">
              {error?.message || t("stock-in-sales-report.theComparisonRequestFailed")}
            </p>
          </div>
          <Button variant="outline" size="sm" onClick={voidAsync(() => refetch())}>
            <RefreshCw className="me-2 h-4 w-4" /> {t("stock-in-sales-report.retry")}
          </Button>
        </div>
      ) : (
        <StockInSalesReportComparisonSection
          data={data}
          formatPeriod={formatPeriod}
          filterScope={filterScope}
          isFetching={isFetching}
          isLoading={isLoading}
          itemMetric={itemMetric}
          {...itemPagination}
          itemRules={itemRules}
          renderValue={renderValue}
          selectedItemMetric={selectedItemMetric}
          setItemMetric={setItemMetric}
          sideALabel={sideALabel}
          sideBLabel={sideBLabel}
          summary={summary}
        />
      )}

      <div className="flex items-center gap-2 text-xs text-muted-foreground">
        <Check className="h-3.5 w-3.5" />
        <span>{t("stock-in-sales-report.directContainerOffloadsOnly")}</span>
      </div>
    </div>
  );
}

function renderStockInSalesReportComparisonDiv() {
  return (
    <div className="flex flex-col items-center gap-3 rounded-xl border border-dashed py-14 text-center">
      <div className="flex h-12 w-12 items-center justify-center rounded-full bg-muted">
        <GitCompare className="h-6 w-6 text-muted-foreground" />
      </div>
      <div>
        <p className="font-medium">
          <StockInSalesReportMessage k="stock-in-sales-report.chooseBothComparisonLocations" />
        </p>
        <p className="mt-1 text-sm text-muted-foreground">
          <StockInSalesReportMessage k="stock-in-sales-report.youMayUseThe" />
        </p>
      </div>
    </div>
  );
}

function GroupingSelect({
  grouping,
  setGrouping,
}: {
  grouping: ReturnType<typeof useStockInSalesReportComparisonState>["grouping"];
  setGrouping: ReturnType<typeof useStockInSalesReportComparisonState>["setGrouping"];
}) {
  const { t } = useModuleTranslation(stockInSalesReportCatalog);
  return (
    <Select value={grouping} onValueChange={(value) => setGrouping(value as GroupingType)}>
      <SelectTrigger
        className="w-full sm:w-32"
        aria-label={t("stock-in-sales-report.grouping")}
        data-testid="select-stock-in-sales-comparison-grouping"
      >
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        <SelectItem value="daily">{t("stock-in-sales-report.daily")}</SelectItem>
        <SelectItem value="monthly">{t("stock-in-sales-report.monthly")}</SelectItem>
        <SelectItem value="yearly">{t("stock-in-sales-report.yearly")}</SelectItem>
      </SelectContent>
    </Select>
  );
}
