import { CheckCircle2, Clock, Layers, Package } from "lucide-react";
import { StatCard } from "@/components/StatCard";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { stockItemsCatalog } from "@/i18n/catalog/stock-items";
import { formatCount } from "@/lib/format";

/** How many items the current filters find, how many of them are in use, and the company's categories. */
export function StockItemsMetrics({
  totalItems,
  inactiveItems,
  categoryCount,
}: {
  totalItems: number;
  /** Undefined until it is known. */
  inactiveItems: number | undefined;
  categoryCount: number;
}) {
  const { t } = useModuleTranslation(stockItemsCatalog);
  const known = inactiveItems !== undefined;
  return (
    <section className="grid grid-cols-2 gap-3 lg:grid-cols-4" aria-label={t("stock-items.stockItemsOverview")}>
      <StatCard
        filled
        title={t("stock-items.totalItems")}
        value={<span data-testid="stock-total-items">{formatCount(totalItems)}</span>}
        icon={Package}
        tone="primary"
      />
      <StatCard
        filled
        title={t("stock-items.categories")}
        value={<span data-testid="stock-category-count">{formatCount(categoryCount)}</span>}
        icon={Layers}
        tone="chart-4"
      />
      <StatCard
        filled
        title={t("stock-items.active")}
        value={<span data-testid="stock-active-count">{known ? formatCount(totalItems - inactiveItems) : "—"}</span>}
        icon={CheckCircle2}
        tone="success"
      />
      <StatCard
        filled
        title={t("stock-items.inactive2")}
        value={<span data-testid="stock-inactive-count">{known ? formatCount(inactiveItems) : "—"}</span>}
        icon={Clock}
        tone="warning"
      />
    </section>
  );
}
