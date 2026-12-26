import { Card, CardContent } from "@/components/ui/card";
import { EmptyState, ErrorState, LoadingState } from "@/components/ui/page-state";
import { useSalesReportDetailModel } from "./useSalesReportDetailModel";
import { SalesReportDetailHeader } from "./components/SalesReportDetailHeader";
import { SalesReportSummaryCards } from "./components/SalesReportSummaryCards";
import { SalesReportItemMobileView } from "./components/SalesReportItemMobileView";
import { SalesReportBySaleView } from "./components/SalesReportBySaleView";
import { SalesReportItemsView } from "./components/SalesReportItemsView";

import type { SalesReportItem } from "./types";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { salesReportCatalog } from "@/i18n/catalog/sales-report";

export default function SalesReportDetail({ stockQueryEnabled = true }: { stockQueryEnabled?: boolean } = {}) {
  const { t } = useModuleTranslation(salesReportCatalog);
  const model = useSalesReportDetailModel();

  const stockQueryHref = makeStockQueryHref(stockQueryEnabled, model.selectedCompanyId, model.allCompanies);

  const hasVisibleSales = model.viewMode === "items" ? model.itemGroups.length > 0 : model.voucherGroups.length > 0;

  const emptyTitle = () =>
    model.items.length === 0
      ? t("sales-report.noSalesDataFound")
      : model.lineRules.noMatches
        ? t("sales-report.noSalesMatchThe")
        : t("sales-report.noSalesMatchThe2");
  return (
    <div className="flex flex-col gap-4 p-3 sm:p-6 w-full min-w-0">
      <SalesReportDetailHeader
        handleBack={model.handleBack}
        displayDate={model.displayDate}
        isCreditSaleParam={model.isCreditSaleParam}
        creditCustomerLabel={model.creditCustomerLabel}
        grouping={model.grouping}
        searchTerm={model.searchTerm}
        plFilter={model.plFilter}
        setPlFilter={model.setPlFilter}
        viewMode={model.viewMode}
        setViewMode={model.setViewMode}
        voucherGroups={model.voucherGroups}
        expandedVouchers={model.expandedVouchers}
        setExpandedVouchers={model.setExpandedVouchers}
        itemGroups={model.itemGroups}
        expandedItems={model.expandedItems}
        setExpandedItems={model.setExpandedItems}
        setExpandedLocations={model.setExpandedLocations}
        hiddenColumns={model.hiddenColumns}
        setHiddenColumns={model.setHiddenColumns}
        ITEM_COLUMNS={model.ITEM_COLUMNS}
        toggleColumn={model.toggleColumn}
        plBasis={model.plBasis}
        setPlBasis={model.setPlBasis}
      />

      {model.isError && (
        <ErrorState
          title={t("sales-report.couldNotLoadSales")}
          description={model.items.length > 0 ? t("sales-report.showingTheLastLoaded") : model.error?.message}
          actionLabel={t("sales-report.retry")}
          onAction={() => void model.refetch()}
          actionPending={model.isFetching}
        />
      )}
      {model.hasSelectedPeriod && !model.isPending && model.lineRules.controls}
      {!model.hasSelectedPeriod ? (
        <EmptyState title={t("sales-report.selectAPeriodFrom")} />
      ) : model.isPending ? (
        <LoadingState title={t("sales-report.loadingSalesDetails")} />
      ) : !hasVisibleSales ? (
        !model.isError && <EmptyState title={emptyTitle()} />
      ) : (
        <div className="space-y-4">
          {model.hasUnverifiedZmw && (
            <p className="text-sm text-muted-foreground" role="status">
              {t("sales-report.someOlderKwachaSales")}
            </p>
          )}
          <SalesReportSummaryCards
            totalQty={model.totalQty}
            totalSales={model.totalSales}
            totalCost={model.totalCost}
            costProfit={model.costProfit}
            totalConfiguredCost={model.totalConfiguredCost}
            configuredProfit={model.configuredProfit}
            formatAmount={model.formatAmount}
          />

          {/* By-Sale table */}
          {model.viewMode === "bySale" &&
            renderSalesReportBySaleView({
              allCompanies: model.allCompanies,
              voucherGroups: model.voucherGroups,
              stockQueryHref,
              expandedVouchers: model.expandedVouchers,
              toggleVoucher: model.toggleVoucher,
              col: model.col,
              plFilter: model.plFilter,
              formatAmount: model.formatAmount,
            })}

          {/* Item-grouped table */}
          {model.viewMode === "items" && (
            <Card>
              <CardContent className="p-0">
                <SalesReportItemsView
                  itemGroups={model.itemGroups}
                  expandedItems={model.expandedItems}
                  toggleItem={model.toggleItem}
                  expandedLocations={model.expandedLocations}
                  toggleLocation={model.toggleLocation}
                  locationColorMap={model.locationColorMap}
                  multipleLocations={model.multipleLocations}
                  col={model.col}
                  plFilter={model.plFilter}
                  totalQty={model.totalQty}
                  totalSales={model.totalSales}
                  totalCost={model.totalCost}
                  totalConfiguredCost={model.totalConfiguredCost}
                  costProfit={model.costProfit}
                  configuredProfit={model.configuredProfit}
                  formatAmount={model.formatAmount}
                />

                {renderSalesReportItemMobileView({
                  itemGroups: model.itemGroups,
                  expandedItems: model.expandedItems,
                  toggleItem: model.toggleItem,
                  multipleLocations: model.multipleLocations,
                  locationColorMap: model.locationColorMap,
                  formatAmount: model.formatAmount,
                  expandedLocations: model.expandedLocations,
                  toggleLocation: model.toggleLocation,
                })}
              </CardContent>
            </Card>
          )}
        </div>
      )}
    </div>
  );
}

function renderSalesReportItemMobileView({
  itemGroups,
  expandedItems,
  toggleItem,
  multipleLocations,
  locationColorMap,
  formatAmount,
  expandedLocations,
  toggleLocation,
}: {
  itemGroups: import("./types").ItemGroup[];
  expandedItems: Set<string>;
  toggleItem: ReturnType<typeof useSalesReportDetailModel>["toggleItem"];
  multipleLocations: boolean;
  locationColorMap: ReturnType<typeof useSalesReportDetailModel>["locationColorMap"];
  formatAmount: ReturnType<typeof useSalesReportDetailModel>["formatAmount"];
  expandedLocations: Set<string>;
  toggleLocation: ReturnType<typeof useSalesReportDetailModel>["toggleLocation"];
}) {
  return (
    <SalesReportItemMobileView
      itemGroups={itemGroups}
      expandedItems={expandedItems}
      toggleItem={toggleItem}
      multipleLocations={multipleLocations}
      locationColorMap={locationColorMap}
      formatAmount={formatAmount}
      expandedLocations={expandedLocations}
      toggleLocation={toggleLocation}
    />
  );
}

function renderSalesReportBySaleView({
  allCompanies,
  voucherGroups,
  stockQueryHref,
  expandedVouchers,
  toggleVoucher,
  col,
  plFilter,
  formatAmount,
}: {
  allCompanies: boolean;
  voucherGroups: ReturnType<typeof useSalesReportDetailModel>["voucherGroups"];
  stockQueryHref: (item: SalesReportItem) => string | undefined;
  expandedVouchers: Set<number>;
  toggleVoucher: (id: number) => void;
  col: ReturnType<typeof useSalesReportDetailModel>["col"];
  plFilter: ReturnType<typeof useSalesReportDetailModel>["plFilter"];
  formatAmount: ReturnType<typeof useSalesReportDetailModel>["formatAmount"];
}) {
  return (
    <SalesReportBySaleView
      allCompanies={allCompanies}
      voucherGroups={voucherGroups}
      stockQueryHref={stockQueryHref}
      expandedVouchers={expandedVouchers}
      toggleVoucher={toggleVoucher}
      col={col}
      plFilter={plFilter}
      formatAmount={formatAmount}
    />
  );
}

function makeStockQueryHref(
  stockQueryEnabled: boolean,
  selectedCompanyId: ReturnType<typeof useSalesReportDetailModel>["selectedCompanyId"],
  allCompanies: boolean
) {
  // Stock Query is scoped to the active company. Never link another company's item into that scope.
  const stockQueryHref = (item: SalesReportItem) => {
    if (!stockQueryEnabled || !selectedCompanyId || !Number.isSafeInteger(item.stockItemId) || item.stockItemId <= 0)
      return undefined;
    if ((allCompanies || item.companyId !== undefined) && item.companyId !== selectedCompanyId) return undefined;
    return `/stock-query/${item.stockItemId}`;
  };
  return stockQueryHref;
}
