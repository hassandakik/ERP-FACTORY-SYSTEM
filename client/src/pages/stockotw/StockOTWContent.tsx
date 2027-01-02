import type { GroupedStockItem } from "../../lib/stockOtwWirePayload";
import type { Currency } from "../../contexts/CurrencyContextValueProvider";
// Extracted from ./StockOTW.tsx to keep that module under the source-size cap.
import { ErrorState, LoadingState } from "@/components/ui/page-state";
import { Button } from "@/components/ui/button";
import { ExportButton } from "@/components/export/ReportExportMenu";
import { DollarSign, Layers, Package, Ship } from "lucide-react";
import { QuietPageHeader } from "@/components/QuietPageHeader";
import { StatCard } from "@/components/StatCard";
import { BLUE_HEAD_CLASS, SURFACE_CLASS } from "@/components/pageLook";
import { cn } from "@/lib/utils";
import CombinedInventory from "@/pages/stockotw/CombinedInventory";
import { useStockOTWContentState } from "./useStockOTWContentState";
import { StockOTWContentSection } from "./StockOTWContentSection";
import { StockOtwResults } from "./StockOtwResults";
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
  const state = useStockOTWContentState(props);
  const {
    categoryOptions,
    clearFilters,
    columnFiltersReady,
    columnCostFieldsAllowed,
    containerGrandTotal,
    containersFailed,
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
  } = state;

  if (showCombined) {
    return <CombinedInventory headerActions={<BackToStockOtwButton onClick={onToggleCombined} />} />;
  }

  return (
    <div className="space-y-4">
      <QuietPageHeader title={t("stockotw.stockOnTheWay")} subtitle={t("stockotw.allStockItemsFrom")}>
        <ExportButton
          size="sm"
          onClick={voidAsync(exportToExcel)}
          busy={isExporting}
          disabled={!columnFiltersReady || filteredItems.length === 0}
          data-testid="button-export-excel"
        />
        {renderCombinedViewToggle(onToggleCombined)}
      </QuietPageHeader>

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
        <StockOtwFigures
          groupedItems={groupedItems}
          columnCostFieldsAllowed={columnCostFieldsAllowed}
          formatAmount={formatAmount}
          containerGrandTotal={containerGrandTotal}
          otwContainerCount={otwContainerCount}
        />
      )}

      <section className={cn(SURFACE_CLASS, BLUE_HEAD_CLASS)}>
        {/* Inline filter row */}
        {stockItems.length > 0 && (
          <div className="p-4">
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
          </div>
        )}

        <StockOtwResults state={state} />
      </section>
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

function StockOtwFigures({
  groupedItems,
  columnCostFieldsAllowed,
  formatAmount,
  containerGrandTotal,
  otwContainerCount,
}: {
  groupedItems: GroupedStockItem[];
  columnCostFieldsAllowed: boolean;
  formatAmount: (amount: number | string | null | undefined, currency?: Currency) => string;
  containerGrandTotal: number;
  otwContainerCount: number;
}) {
  const { t } = useModuleTranslation(stockotwCatalog);
  return (
    <div className="grid grid-cols-2 gap-3 xl:grid-cols-4">
      <StatCard
        filled
        icon={Layers}
        title={t("stockotw.uniqueItems")}
        value={<span data-testid="text-total-items">{groupedItems.length}</span>}
      />
      <StatCard
        filled
        tone="info"
        icon={Package}
        title={t("stockotw.totalQty")}
        value={
          <span data-testid="text-total-quantity">
            {Math.round(groupedItems.reduce((s, i) => s + i.totalQuantity, 0)).toLocaleString()}
          </span>
        }
      />
      {columnCostFieldsAllowed && (
        <StatCard
          filled
          tone="success"
          icon={DollarSign}
          title={t("stockotw.totalValue")}
          value={<span data-testid="text-summary-value">{formatAmount(containerGrandTotal)}</span>}
        />
      )}
      <StatCard
        filled
        tone="warning"
        icon={Ship}
        title={t("stockotw.containersOtw")}
        value={<span data-testid="text-containers-count">{otwContainerCount}</span>}
      />
    </div>
  );
}
