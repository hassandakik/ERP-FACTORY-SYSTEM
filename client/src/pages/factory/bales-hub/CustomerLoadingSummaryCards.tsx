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
  formatNumber: (value: number, maximumFractionDigits?: number) => string;
}

const cardBase =
  "relative min-w-0 overflow-hidden rounded-2xl border px-5 py-5 shadow-sm transition-shadow hover:shadow-md";

export function CustomerLoadingSummaryCards({ summary, formatNumber }: CustomerLoadingSummaryCardsProps) {
  const { t, tNode } = useModuleTranslation(factoryStockCatalog);
  const coverage = Math.max(0, Math.min(100, summary?.productCoveragePct ?? 0));

  return (
    <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-5" data-testid="customer-loading-summary">
      <div
        className={`${cardBase} border-blue-200 bg-blue-50 dark:border-blue-500/50 dark:bg-[hsl(var(--factory-hue)_61%_24%)]  `}
      >
        <div className="absolute -bottom-6 -end-4 opacity-[0.09] dark:opacity-20" aria-hidden="true">
          <Package className="h-28 w-28 text-blue-600 dark:text-blue-300" />
        </div>
        <div className="relative flex items-start justify-between gap-2">
          <span className="text-sm font-medium text-blue-900 dark:text-blue-100">
            {t("factory-stock.totalProducts")}
          </span>
          <div className="rounded-xl bg-blue-100 p-2.5 text-blue-700 dark:bg-blue-400/20 dark:text-blue-200">
            <Package className="h-5 w-5" />
          </div>
        </div>
        <div className="relative mt-3 text-3xl font-bold tracking-tight tabular-nums text-foreground dark:text-white">
          {formatNumber(summary?.totalProducts ?? 0)}
        </div>
        <div className="relative mt-1 text-xs text-blue-800/75 dark:text-blue-100/70">
          {t("factory-stock.productsInCatalog")}
        </div>
      </div>

      <LoadedProductsSection formatNumber={formatNumber} summary={summary} />

      <div className={`${cardBase} border-warning-soft-border bg-amber-50 dark:bg-card  `}>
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
          {formatNumber(summary?.neverLoadedProducts ?? 0)}
        </div>
        <div className="relative mt-1 text-xs text-amber-900/70 dark:text-amber-100/70">
          {t("factory-stock.notYetLoaded")}
        </div>
      </div>

      <div
        className={`${cardBase} border-violet-200 bg-blue-50 dark:border-violet-500/50 dark:bg-[hsl(var(--factory-hue)_45%_30%)]  `}
      >
        <div className="relative flex items-start justify-between gap-2">
          <span className="text-sm font-medium text-violet-950 dark:text-violet-100">
            {t("factory-stock.productCoverage")}
          </span>
          <div className="rounded-xl bg-violet-100 p-2.5 text-violet-700 dark:bg-violet-400/20 dark:text-violet-200">
            <PieChart className="h-5 w-5" />
          </div>
        </div>
        <div className="mt-3 text-3xl font-bold tracking-tight tabular-nums text-foreground dark:text-white">
          {formatNumber(summary?.productCoveragePct ?? 0, 1)}%
        </div>
        <div
          className="mt-3 h-2 overflow-hidden rounded-full bg-violet-200/80 dark:bg-violet-100/20"
          role="progressbar"
          aria-label={t("factory-stock.productCoverage2")}
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={coverage}
        >
          <div className="h-full rounded-full bg-blue-500 " style={{ width: `${coverage}%` }} />
        </div>
      </div>

      <div
        className={`${cardBase} border-cyan-200 bg-blue-50 dark:border-cyan-500/50 dark:bg-[hsl(var(--factory-hue)_68%_22%)]  `}
      >
        <div className="absolute -bottom-6 -end-4 opacity-[0.09] dark:opacity-20" aria-hidden="true">
          <Truck className="h-28 w-28 text-cyan-600 dark:text-cyan-300" />
        </div>
        <div className="relative flex items-start justify-between gap-2">
          <span className="text-sm font-medium text-cyan-950 dark:text-cyan-100">
            {t("factory-stock.totalBalesLoaded")}
          </span>
          <div className="rounded-xl bg-cyan-100 p-2.5 text-cyan-700 dark:bg-cyan-400/20 dark:text-cyan-200">
            <Truck className="h-5 w-5" />
          </div>
        </div>
        <div className="relative mt-3 text-3xl font-bold tracking-tight tabular-nums text-foreground dark:text-white">
          {formatNumber(summary?.totalBalesLoaded ?? 0)}
        </div>
        <div className="relative mt-1 text-xs font-medium tabular-nums text-cyan-900/75 dark:text-cyan-100/80">
          {tNode("factory-stock.kg4", { totalKgLoaded: formatNumber(summary?.totalKgLoaded ?? 0, 1) })}
        </div>
      </div>
    </div>
  );
}

function LoadedProductsSection({
  formatNumber,
  summary,
}: {
  formatNumber: CustomerLoadingSummaryCardsProps["formatNumber"];
  summary: CustomerLoadingSummaryCardsProps["summary"];
}) {
  const { t } = useModuleTranslation(factoryStockCatalog);
  return (
    <div className={`${cardBase} border-success-soft-border bg-emerald-50 dark:bg-card  `}>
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
        {formatNumber(summary?.loadedProducts ?? 0)}
      </div>
      <div className="relative mt-1 text-xs text-emerald-800/75 dark:text-emerald-100/70">
        {t("factory-stock.previouslyLoaded")}
      </div>
    </div>
  );
}
