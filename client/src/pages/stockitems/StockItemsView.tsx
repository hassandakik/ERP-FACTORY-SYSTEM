import { Skeleton } from "@/components/ui/skeleton";
import { ErrorState } from "@/components/ui/page-state";
import "./StockItemsModern.css";
import "./StockItemsTableAndTabs.css";
import { StockItemsViewErpListTableSection } from "./StockItemsViewErpListTableSection";
import { StockItemsViewSection } from "./StockItemsViewSection";
import { StockItemsMobileList } from "./StockItemsMobileList";
import type { StockItemsViewMode } from "./StockItemsFilterBar";
import type { StockItemsListProps } from "./stockItemsFeatureTypes";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { stockItemsCatalog } from "@/i18n/catalog/stock-items";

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
      <div className="space-y-2 p-3 sm:p-4">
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
