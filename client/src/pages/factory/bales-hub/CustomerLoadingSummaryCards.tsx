import { formatCount, formatQuantity } from "@/lib/format";
import { Package, PackageCheck, PackageX, PieChart, Truck } from "lucide-react";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryStockCatalog } from "@/i18n/catalog/factory-stock";

interface CustomerLoadingSummary {
  totalProducts: number;
  loadedProducts: number;
  neverLoadedProducts: number;
  productCoveragePct: number;
  totalBalesLoaded: number;
  totalKgLoaded: number;
}

interface CustomerLoadingSummaryCardsProps {
  summary?: CustomerLoadingSummary;
}

const cardBase =
  "relative min-w-0 overflow-hidden rounded-2xl border px-5 py-5 shadow-sm transition-shadow hover:shadow-md";

export function CustomerLoadingSummaryCards({ summary }: CustomerLoadingSummaryCardsProps) {
  const { t, tNode } = useModuleTranslation(factoryStockCatalog);
  const coverage = Math.max(0, Math.min(100, summary?.productCoveragePct ?? 0));

  return (
    <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-5" data-testid="customer-loading-summary">
      <div className={`${cardBase} border-brand-soft-border bg-brand-soft dark:bg-[hsl(var(--factory-hue)_61%_24%)]  `}>
        <div className="absolute -bottom-6 -end-4 opacity-[0.09] dark:opacity-20" aria-hidden="true">
          <Package className="h-28 w-28 text-brand-soft-foreground" />
        </div>
        <div className="relative flex items-start justify-between gap-2">
          <span className="text-sm font-medium text-brand-soft-foreground">{t("factory-stock.totalProducts")}</span>
          <div className="rounded-xl bg-brand-soft p-2.5 text-brand-soft-foreground">
            <Package className="h-5 w-5" />
          </div>
        </div>
        <div className="relative mt-3 text-3xl font-bold tracking-tight tabular-nums text-foreground dark:text-white">
          {formatCount(summary?.totalProducts ?? 0)}
        </div>
        <div className="relative mt-1 text-xs text-brand-soft-foreground/75">
          {t("factory-stock.productsInCatalog")}
        </div>
      </div>

      <LoadedProductsSection summary={summary} />

      <div className={`${cardBase} border-warning-soft-border bg-warning-soft dark:bg-card  `}>
        <div className="absolute -bottom-6 -end-4 opacity-[0.09] dark:opacity-20" aria-hidden="true">
          <PackageX className="h-28 w-28 text-warning-soft-foreground" />
        </div>
        <div className="relative flex items-start justify-between gap-2">
          <span className="text-sm font-medium text-warning-soft-foreground">{t("factory-stock.neverLoaded2")}</span>
          <div className="rounded-xl bg-warning-soft p-2.5 text-warning-soft-foreground">
            <PackageX className="h-5 w-5" />
          </div>
        </div>
        <div className="relative mt-3 text-3xl font-bold tracking-tight tabular-nums text-foreground dark:text-white">
          {formatCount(summary?.neverLoadedProducts ?? 0)}
        </div>
        <div className="relative mt-1 text-xs text-warning-soft-foreground/70">{t("factory-stock.notYetLoaded")}</div>
      </div>

      <div className={`${cardBase} border-brand-soft-border bg-brand-soft dark:bg-[hsl(var(--factory-hue)_45%_30%)]  `}>
        <div className="relative flex items-start justify-between gap-2">
          <span className="text-sm font-medium text-brand-soft-foreground">{t("factory-stock.productCoverage")}</span>
          <div className="rounded-xl bg-brand-soft p-2.5 text-brand-soft-foreground">
            <PieChart className="h-5 w-5" />
          </div>
        </div>
        <div className="mt-3 text-3xl font-bold tracking-tight tabular-nums text-foreground dark:text-white">
          {formatQuantity(summary?.productCoveragePct ?? 0, 1)}%
        </div>
        <div
          className="mt-3 h-2 overflow-hidden rounded-full bg-brand-soft/80"
          role="progressbar"
          aria-label={t("factory-stock.productCoverage2")}
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={coverage}
        >
          <div className="h-full rounded-full bg-brand " style={{ width: `${coverage}%` }} />
        </div>
      </div>

      <div className={`${cardBase} border-tone-cyan/40 bg-brand-soft dark:bg-[hsl(var(--factory-hue)_68%_22%)]  `}>
        <div className="absolute -bottom-6 -end-4 opacity-[0.09] dark:opacity-20" aria-hidden="true">
          <Truck className="h-28 w-28 text-tone-cyan-ink" />
        </div>
        <div className="relative flex items-start justify-between gap-2">
          <span className="text-sm font-medium text-tone-cyan-ink">{t("factory-stock.totalBalesLoaded")}</span>
          <div className="rounded-xl bg-tone-cyan/15 p-2.5 text-tone-cyan-ink">
            <Truck className="h-5 w-5" />
          </div>
        </div>
        <div className="relative mt-3 text-3xl font-bold tracking-tight tabular-nums text-foreground dark:text-white">
          {formatCount(summary?.totalBalesLoaded ?? 0)}
        </div>
        <div className="relative mt-1 text-xs font-medium tabular-nums text-tone-cyan-ink/75">
          {tNode("factory-stock.kg4", { totalKgLoaded: formatQuantity(summary?.totalKgLoaded ?? 0, 1) })}
        </div>
      </div>
    </div>
  );
}

function LoadedProductsSection({ summary }: { summary: CustomerLoadingSummaryCardsProps["summary"] }) {
  const { t } = useModuleTranslation(factoryStockCatalog);
  return (
    <div className={`${cardBase} border-success-soft-border bg-success-soft dark:bg-card  `}>
      <div className="absolute -bottom-6 -end-4 opacity-[0.09] dark:opacity-20" aria-hidden="true">
        <PackageCheck className="h-28 w-28 text-success-soft-foreground" />
      </div>
      <div className="relative flex items-start justify-between gap-2">
        <span className="text-sm font-medium text-success-soft-foreground">{t("factory-stock.loadedProducts")}</span>
        <div className="rounded-xl bg-success-soft p-2.5 text-success-soft-foreground">
          <PackageCheck className="h-5 w-5" />
        </div>
      </div>
      <div className="relative mt-3 text-3xl font-bold tracking-tight tabular-nums text-foreground dark:text-white">
        {formatCount(summary?.loadedProducts ?? 0)}
      </div>
      <div className="relative mt-1 text-xs text-success-soft-foreground/75">{t("factory-stock.previouslyLoaded")}</div>
    </div>
  );
}
