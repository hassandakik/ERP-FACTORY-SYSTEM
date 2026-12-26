// Extracted from ./BalesHistory.tsx
import { type ReactNode } from "react";
import { Package } from "lucide-react";
import { Skeleton } from "@/components/ui/skeleton";
import { EmptyState } from "@/components/ui/page-state";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryStockCatalog } from "@/i18n/catalog/factory-stock";

export function BaleResults({
  isLoading,
  isEmpty,
  searchTerm,
  children,
}: {
  isLoading: boolean;
  isEmpty: boolean;
  searchTerm: string;
  children: ReactNode;
}) {
  const { t } = useModuleTranslation(factoryStockCatalog);
  if (isLoading) {
    return (
      <div role="status" aria-label={t("factory-stock.loadingBales")}>
        <Skeleton className="h-96 w-full" />
      </div>
    );
  }
  if (isEmpty) {
    return (
      <EmptyState
        icon={Package}
        title={t("factory-stock.noBalesFound")}
        description={searchTerm ? t("factory-stock.tryADifferentSearch") : undefined}
      />
    );
  }
  return children;
}
