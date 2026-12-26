// Extracted from ./StockOTW.tsx to keep that module under the source-size cap.
import { EmptyState, ErrorState, LoadingState } from "@/components/ui/page-state";
import { Button } from "@/components/ui/button";
import { ExportButton } from "@/components/export/ReportExportMenu";
import { Layers, Package, Ship } from "lucide-react";
import { PageHeader } from "@/components/PageHeader";
import CombinedInventory from "@/pages/stockotw/CombinedInventory";
import { useStockOTWContentState } from "./useStockOTWContentState";
import { StockOTWContentSection } from "./StockOTWContentSection";
import { StockOTWContentContent } from "./StockOTWContentContent";
import { voidAsync } from "@/lib/voidAsync";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { stockotwCatalog, StockotwMessage } from "@/i18n/catalog/stockotw";

function BackToStockOtwButton({ onClick }: { onClick: () => void }) {
  const { t } = useModuleTranslation(stockotwCatalog);
  return (
    <Button
      variant="outline"
      size="sm"
      onClick={onClick}
      data-testid="button-toggle-combined"
      className="shrink-0 gap-2"
    >
      <Ship className="h-4 w-4" />
      {t("stockotw.stockOtw")}
    </Button>
  );
}

export function StockOTWContent(props: { showCombined: boolean; onToggleCombined: () => void }) {
  const { t } = useModuleTranslation(stockotwCatalog);
  const {
    categoryOptions,
    clearFilters,
    columnFiltersReady,
    columnCostFieldsAllowed,
    columnFilterScope,
    columnRules,
    containerGrandTotal,
    containersFailed,
    displayTotal,
    expandedItems,
    exportToExcel,
    filteredItems,
    formatAmount,
    gradeOptions,
    groupedItems,
    hasActiveFilters,
    hasErrors,
    hasLoadedSources,
    isRetrying,
    isExporting,
    isLoading,
    onToggleCombined,
    otwContainerCount,
    otwItemsFailed,
    retryFailedQueries,
    searchTerm,
    selectedCategory,
    selectedGrade,
    selectedSupplier,
    setSearchTerm,
    setSelectedCategory,
    setSelectedGrade,
    setSelectedSupplier,
    showCombined,
    spContainersFailed,
    stockItems,
    supplierOptions,
    toggleItemExpanded,
    totalQuantity,
    uniqueItemCount,
  } = useStockOTWContentState(props);

  if (showCombined) {
    return <CombinedInventory headerActions={<BackToStockOtwButton onClick={onToggleCombined} />} />;
  }

  const renderStockOTWContentContent = () =>
    filteredItems.length === 0
      ? hasLoadedSources &&
        !hasErrors && (
          <EmptyState
            icon={Ship}
            title={
              stockItems.length === 0
                ? t("stockotw.noStockOnThe")
                : columnRules.noMatches
                  ? t("stockotw.noItemsMatchThe")
                  : t("stockotw.noItemsMatchYour2")
            }
          />
        )
      : hasLoadedSources && (
          <StockOTWContentContent
            columnFiltersReady={columnFiltersReady}
            columnCostFieldsAllowed={columnCostFieldsAllowed}
            columnFilterScope={columnFilterScope}
            displayTotal={displayTotal}
            expandedItems={expandedItems}
            filteredItems={filteredItems}
            formatAmount={formatAmount}
            toggleItemExpanded={toggleItemExpanded}
            totalQuantity={totalQuantity}
            uniqueItemCount={uniqueItemCount}
          />
        );
  return (
    <div className="space-y-4 sm:space-y-6">
      <PageHeader title={t("stockotw.stockOnTheWay")} subtitle={t("stockotw.allStockItemsFrom")}>
        <ExportButton
          size="sm"
          onClick={voidAsync(exportToExcel)}
          busy={isExporting}
          disabled={!columnFiltersReady || filteredItems.length === 0}
          data-testid="button-export-excel"
        />
        {renderCombinedViewToggle(onToggleCombined)}
      </PageHeader>

      {isLoading && <LoadingState title={t("stockotw.loadingStockOnThe")} />}
      {hasErrors && (
        <ErrorState
          title={hasLoadedSources ? t("stockotw.couldNotRefreshStock") : t("stockotw.couldNotLoadAll")}
          description={[
            containersFailed && "Failed to load containers.",
            otwItemsFailed && "Failed to load stock items.",
            spContainersFailed && "Failed to load Supplier Partner containers.",
            hasLoadedSources && "Showing the last loaded data.",
          ]
            .filter(Boolean)
            .join(" ")}
          actionLabel={t("stockotw.retry")}
          onAction={retryFailedQueries}
          actionPending={isRetrying}
        />
      )}

      {/* Stats bar */}
      {hasLoadedSources && otwContainerCount > 0 && (
        <div className="flex flex-wrap gap-3">
          <ContainersOtwSection otwContainerCount={otwContainerCount} />
          <div className="flex items-center gap-2 bg-muted/60 rounded-lg px-3 py-2">
            <Package className="h-4 w-4 text-muted-foreground" />
            <span className="text-sm font-semibold" data-testid="text-total-items">
              {groupedItems.length}
            </span>
            <span className="text-xs text-muted-foreground">{t("stockotw.uniqueItems")}</span>
          </div>
          <div className="flex items-center gap-2 bg-muted/60 rounded-lg px-3 py-2">
            <span className="text-sm font-semibold font-mono" data-testid="text-total-quantity">
              {Math.round(groupedItems.reduce((s, i) => s + i.totalQuantity, 0)).toLocaleString()}
            </span>
            <span className="text-xs text-muted-foreground">{t("stockotw.totalQty")}</span>
          </div>
          {columnCostFieldsAllowed && (
            <div className="flex items-center gap-2 bg-primary/10 rounded-lg px-3 py-2">
              <span className="text-sm font-semibold font-mono text-primary" data-testid="text-summary-value">
                {formatAmount(containerGrandTotal)}
              </span>
              <span className="text-xs text-muted-foreground">{t("stockotw.totalValue")}</span>
            </div>
          )}
        </div>
      )}

      {/* Inline filter row */}
      {stockItems.length > 0 && (
        <StockOTWContentSection
          categoryOptions={categoryOptions}
          clearFilters={clearFilters}
          gradeOptions={gradeOptions}
          hasActiveFilters={hasActiveFilters}
          searchTerm={searchTerm}
          selectedCategory={selectedCategory}
          selectedGrade={selectedGrade}
          selectedSupplier={selectedSupplier}
          setSearchTerm={setSearchTerm}
          setSelectedCategory={setSelectedCategory}
          setSelectedGrade={setSelectedGrade}
          setSelectedSupplier={setSelectedSupplier}
          supplierOptions={supplierOptions}
        />
      )}

      {columnRules.controls}
      {/* Content */}
      {renderStockOTWContentContent()}
    </div>
  );
}

function ContainersOtwSection({ otwContainerCount }: { otwContainerCount: number }) {
  const { t } = useModuleTranslation(stockotwCatalog);
  return (
    <div className="flex items-center gap-2 bg-blue-500/10 rounded-lg px-3 py-2">
      <Ship className="h-4 w-4 text-blue-600 dark:text-blue-400" />
      <span className="text-sm font-semibold text-blue-700 dark:text-blue-300" data-testid="text-containers-count">
        {otwContainerCount}
      </span>
      <span className="text-xs text-muted-foreground">{t("stockotw.containersOtw")}</span>
    </div>
  );
}

function renderCombinedViewToggle(onToggleCombined: () => void) {
  return (
    <Button
      variant="outline"
      size="sm"
      onClick={onToggleCombined}
      data-testid="button-toggle-combined"
      className="gap-2"
    >
      <Layers className="h-4 w-4" />
      <StockotwMessage k="stockotw.combined" />
    </Button>
  );
}
