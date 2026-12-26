// Extracted from ./BalesHistory.tsx
import { ChevronLeft, ChevronRight } from "lucide-react";
import { Button } from "@/components/ui/button";
import { formatCount } from "@/lib/formatNumber";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryStockCatalog } from "@/i18n/catalog/factory-stock";

/** Server page controls; `total` is the server count of the (column-filtered) result. */
export function BalesHistoryPagination({
  page,
  pages,
  total,
  setPage,
}: {
  page: number;
  pages: number;
  total: number;
  setPage: (page: number) => void;
}) {
  const { t, tNode } = useModuleTranslation(factoryStockCatalog);
  if (pages <= 1) return null;
  return (
    <div className="bales-modern-pagination flex items-center justify-between">
      <span className="text-sm text-muted-foreground">
        {tNode("factory-stock.pageOfBalesTotal", { page, pages, total: formatCount(total) })}
      </span>
      <div className="flex items-center gap-1">
        <Button variant="outline" size="sm" onClick={() => setPage(page - 1)} disabled={page === 1}>
          <ChevronLeft className="h-4 w-4 rtl:-scale-x-100" />
          {t("factory-stock.prev")}
        </Button>
        <Button variant="outline" size="sm" onClick={() => setPage(page + 1)} disabled={page >= pages}>
          {t("factory-stock.next")}
          <ChevronRight className="h-4 w-4 rtl:-scale-x-100" />
        </Button>
      </div>
    </div>
  );
}
