import { Skeleton } from "@/components/ui/skeleton";
import { ErrorState } from "@/components/ui/page-state";
import { Layers, Package } from "lucide-react";
import "./StockItemsModern.css";
import "./StockItemsTableAndTabs.css";
import { StockItemsViewErpListTableSection } from "./StockItemsViewErpListTableSection";
import { StockItemsViewSection } from "./StockItemsViewSection";
import { StockItemsMobileList } from "./StockItemsMobileList";
import type { StockItemsViewMode } from "./StockItemsFilterBar";
import type { StockItemsListProps } from "./stockItemsFeatureTypes";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { stockItemsCatalog } from "@/i18n/catalog/stock-items";

/** The total items and category count cards. */
export function StockItemsMetrics({ totalItems, categoryCount }: { totalItems: number; categoryCount: number }) {
  const { t } = useModuleTranslation(stockItemsCatalog);
  return (
    <div className="stock-items-metrics" aria-label={t("stock-items.stockItemsOverview")}>
      <div className="stock-items-metric stock-items-metric-purple">
        <span className="stock-items-metric-icon">
          <Package className="h-6 w-6" aria-hidden="true" />
        </span>
        <div className="stock-items-metric-info">
          <span className="stock-items-metric-label">{t("stock-items.totalItems")}</span>
          <strong className="stock-items-metric-value" data-testid="stock-total-items">
            {totalItems.toLocaleString()}
          </strong>
        </div>
        <svg className="stock-items-sparkline" viewBox="0 0 160 52" fill="none" aria-hidden="true">
          <path
            d="M2 44 C24 42 27 12 51 21 S81 46 101 28 S133 7 158 4"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
          />
        </svg>
      </div>
      <div className="stock-items-metric stock-items-metric-blue">
        <span className="stock-items-metric-icon">
          <Layers className="h-6 w-6" aria-hidden="true" />
        </span>
        <div className="stock-items-metric-info">
          <span className="stock-items-metric-label">{t("stock-items.categories")}</span>
          <strong className="stock-items-metric-value" data-testid="stock-category-count">
            {categoryCount}
          </strong>
        </div>
        <svg className="stock-items-sparkline" viewBox="0 0 160 52" fill="none" aria-hidden="true">
          <path
            d="M2 44 C20 37 29 12 53 18 S85 39 110 24 S135 7 158 14"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
          />
        </svg>
      </div>
    </div>
  );
}

/** Loading, error, or the table/grid (wide screens) and the card list (phones). */
export function StockItemsListContent({
  list,
  companyId,
  viewMode,
  formatAmount,
  hideStockRates,
}: {
  list: StockItemsListProps;
  companyId: number | undefined;
  viewMode: StockItemsViewMode;
  formatAmount: (value: string) => string;
  hideStockRates: boolean;
}) {
  const { t } = useModuleTranslation(stockItemsCatalog);
  const { isLoading, isError, error, refetch } = list.page;
  if (isLoading) {
    return (
      <div className="space-y-2">
        <Skeleton className="h-12 w-full" />
        <Skeleton className="h-12 w-full" />
        <Skeleton className="h-12 w-full" />
        <Skeleton className="h-12 w-full" />
        <Skeleton className="h-12 w-full" />
      </div>
    );
  }
  if (isError) {
    return (
      <ErrorState
        title={t("stock-items.couldNotLoadStock2")}
        description={error instanceof Error ? error.message : t("stock-items.stockItemsCouldNot")}
        actionLabel={t("stock-items.tryAgain")}
        onAction={() => void refetch()}
        data-testid="stock-items-error"
      />
    );
  }
  return (
    <>
      {viewMode === "list" ? (
        <StockItemsViewErpListTableSection {...list} companyId={companyId} />
      ) : (
        <StockItemsViewSection {...list} />
      )}
      <StockItemsMobileList {...list} formatAmount={formatAmount} hideStockRates={hideStockRates} />
    </>
  );
}
