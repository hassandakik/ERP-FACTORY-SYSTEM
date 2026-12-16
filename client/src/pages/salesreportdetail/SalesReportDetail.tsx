import { Card, CardContent } from "@/components/ui/card";
import { EmptyState, ErrorState, LoadingState } from "@/components/ui/page-state";
import { useSalesReportDetailModel } from "./useSalesReportDetailModel";
import { SalesReportDetailHeader } from "./components/SalesReportDetailHeader";
import { SalesReportSummaryCards } from "./components/SalesReportSummaryCards";
import { SalesReportItemMobileView } from "./components/SalesReportItemMobileView";
import { SalesReportBySaleView } from "./components/SalesReportBySaleView";
import { SalesReportItemsView } from "./components/SalesReportItemsView";

import type { SalesReportItem } from "./types";

export default function SalesReportDetail({ stockQueryEnabled = true }: { stockQueryEnabled?: boolean } = {}) {
  const {
    handleBack,
    formatAmount,
    hasUnverifiedZmw,
    plFilter,
    setPlFilter,
    plBasis,
    setPlBasis,
    expandedItems,
    setExpandedItems,
    expandedLocations,
    setExpandedLocations,
    viewMode,
    setViewMode,
    expandedVouchers,
    setExpandedVouchers,
    ITEM_COLUMNS,
    hiddenColumns,
    setHiddenColumns,
    col,
    toggleColumn,
    displayDate,
    hasSelectedPeriod,
    grouping,
    allCompanies,
    selectedCompanyId,
    isCreditSaleParam,
    searchTerm,
    items,
    error,
    isError,
    isFetching,
    isPending,
    refetch,
    itemGroups,
    locationColorMap,
    multipleLocations,
    toggleItem,
    toggleLocation,
    creditCustomerLabel,
    totalQty,
    totalSales,
    totalCost,
    totalConfiguredCost,
    costProfit,
    configuredProfit,
    voucherGroups,
    toggleVoucher,
    lineRules,
  } = useSalesReportDetailModel();

  // Stock Query is scoped to the active company. Never link another company's item into that scope.
  const stockQueryHref = (item: SalesReportItem) => {
    if (!stockQueryEnabled || !selectedCompanyId || !Number.isSafeInteger(item.stockItemId) || item.stockItemId <= 0)
      return undefined;
    if ((allCompanies || item.companyId !== undefined) && item.companyId !== selectedCompanyId) return undefined;
    return `/stock-query/${item.stockItemId}`;
  };

  const hasVisibleSales = viewMode === "items" ? itemGroups.length > 0 : voucherGroups.length > 0;

  return (
    <div className="flex flex-col gap-4 p-3 sm:p-6 w-full min-w-0">
      <SalesReportDetailHeader
        handleBack={handleBack}
        displayDate={displayDate}
        isCreditSaleParam={isCreditSaleParam}
        creditCustomerLabel={creditCustomerLabel}
        grouping={grouping}
        searchTerm={searchTerm}
        plFilter={plFilter}
        setPlFilter={setPlFilter}
        viewMode={viewMode}
        setViewMode={setViewMode}
        voucherGroups={voucherGroups}
        expandedVouchers={expandedVouchers}
        setExpandedVouchers={setExpandedVouchers}
        itemGroups={itemGroups}
        expandedItems={expandedItems}
        setExpandedItems={setExpandedItems}
        setExpandedLocations={setExpandedLocations}
        hiddenColumns={hiddenColumns}
        setHiddenColumns={setHiddenColumns}
        ITEM_COLUMNS={ITEM_COLUMNS}
        toggleColumn={toggleColumn}
        plBasis={plBasis}
        setPlBasis={setPlBasis}
      />

      {isError && (
        <ErrorState
          title="Could not load sales details"
          description={items.length > 0 ? "Showing the last loaded sales details." : error?.message}
          actionLabel="Retry"
          onAction={() => void refetch()}
          actionPending={isFetching}
        />
      )}
      {hasSelectedPeriod && !isPending && lineRules.controls}
      {!hasSelectedPeriod ? (
        <EmptyState title="Select a period from the Sales Report" />
      ) : isPending ? (
        <LoadingState title="Loading sales details…" />
      ) : !hasVisibleSales ? (
        !isError && (
          <EmptyState
            title={
              items.length === 0
                ? "No sales data found for this period."
                : lineRules.noMatches
                  ? "No sales match the column filters."
                  : "No sales match the selected filters."
            }
          />
        )
      ) : (
        <div className="space-y-4">
          {hasUnverifiedZmw && (
            <p className="text-sm text-muted-foreground" role="status">
              Some older Kwacha sales could not be reconciled to their original posted amounts. Their displayed values
              are estimates.
            </p>
          )}
          <SalesReportSummaryCards
            totalQty={totalQty}
            totalSales={totalSales}
            totalCost={totalCost}
            costProfit={costProfit}
            totalConfiguredCost={totalConfiguredCost}
            configuredProfit={configuredProfit}
            formatAmount={formatAmount}
          />

          {/* By-Sale table */}
          {viewMode === "bySale" && (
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
          )}

          {/* Item-grouped table */}
          {viewMode === "items" && (
            <Card>
              <CardContent className="p-0">
                <SalesReportItemsView
                  itemGroups={itemGroups}
                  expandedItems={expandedItems}
                  toggleItem={toggleItem}
                  expandedLocations={expandedLocations}
                  toggleLocation={toggleLocation}
                  locationColorMap={locationColorMap}
                  multipleLocations={multipleLocations}
                  col={col}
                  plFilter={plFilter}
                  totalQty={totalQty}
                  totalSales={totalSales}
                  totalCost={totalCost}
                  totalConfiguredCost={totalConfiguredCost}
                  costProfit={costProfit}
                  configuredProfit={configuredProfit}
                  formatAmount={formatAmount}
                />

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
              </CardContent>
            </Card>
          )}
        </div>
      )}
    </div>
  );
}
