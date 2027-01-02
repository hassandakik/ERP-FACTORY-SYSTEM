import { Search } from "lucide-react";
import { EmptyState } from "@/components/ui/page-state";
import { Skeleton } from "@/components/ui/skeleton";
import { formatErpNumber } from "@/erp-core";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { stockQueryCatalog } from "@/i18n/catalog/stock-query";

export function NoStockItems({ hasSearch }: { hasSearch: boolean }) {
  const { t } = useModuleTranslation(stockQueryCatalog);
  return (
    <EmptyState
      icon={Search}
      title={hasSearch ? t("stock-query.noItemsMatchYour") : t("stock-query.searchForAStock")}
      description={hasSearch ? t("stock-query.tryADifferentName") : undefined}
      className="py-20"
    />
  );
}

export function StockQuerySkeleton() {
  return (
    <div className="border rounded-xl overflow-hidden">
      <div className="bg-muted/40 border-b h-11" />
      {Array.from({ length: 6 }).map((_, i) => (
        <div key={i} className="flex items-center gap-4 px-4 py-3 border-b last:border-0">
          <Skeleton className="h-4 w-20" />
          <Skeleton className="h-4 flex-1" />
          <Skeleton className="h-5 w-14 rounded-full" />
        </div>
      ))}
    </div>
  );
}

export function StockResultCount({
  isLoading,
  itemCount,
  hasSearch,
  totalResults,
  debouncedSearch,
}: {
  isLoading: boolean;
  itemCount: number;
  hasSearch: boolean;
  totalResults: number;
  debouncedSearch: string;
}) {
  const { t } = useModuleTranslation(stockQueryCatalog);
  return (
    !isLoading &&
    (itemCount > 0 || hasSearch) && (
      <p className="text-sm text-muted-foreground">
        {hasSearch
          ? t("stock-query.itemsMatch", {
              count: Number(totalResults),
              totalResults: formatErpNumber(totalResults, { maximumFractionDigits: 0 }),
              debouncedSearch,
            })
          : t("stock-query.items", {
              count: Number(totalResults),
              totalResults: formatErpNumber(totalResults, { maximumFractionDigits: 0 }),
            })}
      </p>
    )
  );
}
