import { formatQuantity, formatNumber } from "@/lib/format";
import { BrowseRangeNavigation } from "@/components/ui/browse-date-navigation";
import { PageHeader } from "@/components/PageHeader";
import { Skeleton } from "@/components/ui/skeleton";
import { AlertTriangle, Package, Scale, BarChart3, TrendingUp, Coins, Layers3 } from "lucide-react";
import { fmtDateRange } from "./utils";
import { useSignedDisplayUsdFormatter } from "@/hooks/use-display-usd-formatter";
import { BaleComparisonFilters } from "./components/BaleComparisonFilters";
import { StatCard, type StatValueTone } from "@/components/StatCard";
import { ComparisonPresetPicker } from "./components/ComparisonPresetPicker";
import { PeriodOverviewCard } from "./components/PeriodOverviewCard";
import type { RouteComponentProps } from "wouter";
import { useProductionComparisonModel } from "./useProductionComparisonModel";
import { BaleComparisonTable } from "./components/BaleComparisonTable";
import { SupplierMixSection } from "./components/SupplierMixSection";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryProductionCatalog } from "@/i18n/catalog/factory-production";

/** Routed standalone (receives route props) or embedded as a hub tab panel. */
type EmbeddablePageProps = { embedded?: boolean } & Partial<RouteComponentProps>;
// ── Date helpers ─────────────────────────────────────────────────────────────

/** One custom period's start and end dates, named by the period for assistive technology. */
function PeriodRangeInputs(props: {
  title: string;
  range: [string, string];
  onChange: (range: [string, string]) => void;
}) {
  const { t } = useModuleTranslation(factoryProductionCatalog);
  const { title, range, onChange } = props;
  return (
    <div className="space-y-2" role="group" aria-label={title}>
      <p className="text-sm font-semibold">{title}</p>
      <div className="flex flex-wrap items-center gap-2">
        <BrowseRangeNavigation
          from={range[0]}
          to={range[1]}
          onChange={(from, to) => onChange([from, to])}
          scopeKey={`production-comparison:${title}`}
          primary={title === "Period A"}
          navigationLabel={t("factory-production.navigation", { title: String(title) })}
          showKeyboardDefault
        >
          <div className="flex min-w-0 flex-wrap items-end gap-2">
            <input
              type="date"
              aria-label={t("factory-production.startDate")}
              className="rounded-lg border bg-background px-3 py-2 text-sm"
              value={range[0]}
              onChange={(e) => onChange([e.target.value, range[1]])}
            />
            <span className="text-sm text-muted-foreground">{t("factory-production.to2")}</span>
            <input
              type="date"
              aria-label={t("factory-production.endDate")}
              className="rounded-lg border bg-background px-3 py-2 text-sm"
              value={range[1]}
              onChange={(e) => onChange([range[0], e.target.value])}
            />
          </div>
        </BrowseRangeNavigation>
      </div>
    </div>
  );
}

/** Green above zero, red below, plain at zero or when there is no figure. */
function signTone(value: number | null | undefined): StatValueTone {
  if (!value) return "default";
  return value > 0 ? "success" : "destructive";
}

/** `embedded`: rendered as the Others hub "Comparison" tab, whose PageHeader already titles the page. */
export default function ProductionComparison({ embedded = false }: EmbeddablePageProps) {
  const { t, tNode } = useModuleTranslation(factoryProductionCatalog);
  const fmtMoney = useSignedDisplayUsdFormatter();
  const m = useProductionComparisonModel();

  const renderFetchState = () =>
    !m.isLoading &&
    m.fetchError && (
      <div className="flex items-start gap-3 rounded-lg border border-destructive/30 bg-destructive/10 p-4 text-sm text-destructive">
        <AlertTriangle className="h-4 w-4 mt-0.5 shrink-0" />
        <div>
          <p className="font-medium">{t("factory-production.failedToLoadProduction2")}</p>
          <p className="text-xs mt-0.5 opacity-80">{(m.fetchError as Error).message}</p>
        </div>
      </div>
    );
  const compareProfits = () =>
    m.profitDiff != null && m.profitB != null && m.profitB !== 0
      ? " · " + ((m.profitDiff / Math.abs(m.profitB)) * 100).toFixed(1) + "%"
      : "";
  const renderTrendingUp = () =>
    !m.costsHidden &&
    (m.profitA != null || m.profitB != null) && (
      <>
        <StatCard
          title={t("factory-production.productionProfit", { labelA: String(m.labelA) })}
          value={m.profitA != null ? fmtMoney(m.profitA) : "—"}
          hint={fmtDateRange(m.rangeA[0], m.rangeA[1])}
          tone="warning"
          valueTone={signTone(m.profitA)}
          icon={<Coins className="h-5 w-5" />}
        />
        <StatCard
          title={t("factory-production.productionProfit2", { labelB: String(m.labelB) })}
          value={m.profitB != null ? fmtMoney(m.profitB) : "—"}
          hint={fmtDateRange(m.rangeB[0], m.rangeB[1])}
          tone="chart-3"
          valueTone={signTone(m.profitB)}
          icon={<Coins className="h-5 w-5" />}
        />
        <StatCard
          title={t("factory-production.profitDifference")}
          value={m.profitDiff != null ? fmtMoney(m.profitDiff) : "—"}
          hint={t("factory-production.vs", {
            labelA: String(m.labelA),
            labelB: String(m.labelB),
            compareProfits: String(compareProfits()),
          })}
          tone="info"
          valueTone={signTone(m.profitDiff)}
          icon={<TrendingUp className="h-5 w-5" />}
        />
      </>
    );
  return (
    <div className="flex min-w-0 flex-col gap-4 p-3 sm:p-4 lg:p-5" data-testid="production-comparison-dashboard">
      {/* Header + preset buttons */}
      {embedded ? (
        // Others hub "Comparison" tab: the hub PageHeader titles the page; keep the period picker only.
        <div className="flex flex-wrap justify-end">
          <ComparisonPresetPicker preset={m.preset} onChange={m.setPreset} />
        </div>
      ) : (
        <PageHeader
          title={t("factory-production.productionComparison")}
          subtitle={t("factory-production.compareOutputWeightCost")}
          icon={<BarChart3 className="h-5 w-5" />}
        >
          <ComparisonPresetPicker preset={m.preset} onChange={m.setPreset} />
        </PageHeader>
      )}

      {/* Custom date pickers */}
      {m.preset === "custom" && (
        <div className="grid grid-cols-1 gap-4 rounded-2xl border border-border/70 bg-card p-4 shadow-sm sm:grid-cols-2">
          <PeriodRangeInputs title={t("factory-production.periodA")} range={m.customA} onChange={m.setCustomA} />
          <PeriodRangeInputs title={t("factory-production.periodB")} range={m.customB} onChange={m.setCustomB} />
        </div>
      )}

      {/* Loading skeletons */}
      {m.isLoading && (
        <div className="space-y-4">
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            {Array.from({ length: 7 }).map((_, i) => (
              <Skeleton key={i} className="h-24 rounded-xl" />
            ))}
          </div>
          <Skeleton className="h-64 rounded-xl" />
        </div>
      )}

      {/* Error state */}
      {renderFetchState()}

      {/* Content */}
      {!m.isLoading && !m.fetchError && (
        <>
          {/* Period cards: the bars represent real product quantities, not invented history. */}
          <div className="grid grid-cols-1 gap-3 xl:grid-cols-2">
            <PeriodOverviewCard
              label={m.labelA}
              range={fmtDateRange(m.rangeA[0], m.rangeA[1])}
              bales={m.totalABales}
              kilograms={m.totalAKg}
              products={m.filtered.map((r) => ({
                articleCode: r.articleCode,
                productName: r.productName,
                categoryName: r.categoryName,
                qty: r.aQty,
                totalWeightKg: r.aKg,
              }))}
              tone="blue"
            />
            <PeriodOverviewCard
              label={m.labelB}
              range={fmtDateRange(m.rangeB[0], m.rangeB[1])}
              bales={m.totalBBales}
              kilograms={m.totalBKg}
              products={m.filtered.map((r) => ({
                articleCode: r.articleCode,
                productName: r.productName,
                categoryName: r.categoryName,
                qty: r.bQty,
                totalWeightKg: r.bKg,
              }))}
              tone="violet"
            />
          </div>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-5">
            <BaleDifferenceSection m={m} />
            <StatCard
              title={t("factory-production.kilogramDifference")}
              value={(m.kgDiff > 0 ? "+" : "") + formatQuantity(m.kgDiff, 1) + " kg"}
              hint={t("factory-production.vs2", {
                labelA: String(m.labelA),
                labelB: String(m.labelB),
                value: String(m.totalBKg > 0 ? " · " + ((m.kgDiff / m.totalBKg) * 100).toFixed(1) + "%" : ""),
              })}
              tone="primary"
              icon={<Scale className="h-5 w-5" />}
              valueTone={signTone(m.kgDiff)}
            />
            {renderTrendingUp()}
          </div>
          {/* Existing batch metrics remain available and keep the same filters. */}
          <div className="flex flex-wrap items-center gap-x-5 gap-y-2 rounded-xl border border-border/60 bg-muted/25 px-4 py-3 text-xs text-muted-foreground">
            <span className="inline-flex items-center gap-2 font-semibold text-foreground">
              <Layers3 className="h-4 w-4 text-brand-soft-foreground" /> {t("factory-production.mixBatches2")}
            </span>
            <span>
              {tNode("factory-production.batchesKg", {
                labelA: <strong className="text-foreground">{m.labelA}:</strong>,
                fmtNum: formatNumber(m.totalABatches),
                fmtKg: formatQuantity(m.totalABatchAmount, 1),
              })}
            </span>
            <span>
              {tNode("factory-production.batchesKg2", {
                labelB: <strong className="text-foreground">{m.labelB}:</strong>,
                fmtNum: formatNumber(m.totalBBatches),
                fmtKg: formatQuantity(m.totalBBatchAmount, 1),
              })}
            </span>
            <span className="sm:ms-auto">{t("factory-production.respondsToProductionFilters")}</span>
          </div>

          {/* ── Mix by Supplier ── */}
          <SupplierMixSection m={m} />
          {/* ── Bale filters ── */}
          <div className="rounded-2xl border border-border/70 bg-card p-3 shadow-sm sm:p-4">
            <BaleComparisonFilters
              categories={m.categories}
              grades={m.grades}
              workerOptions={m.workerOptions}
              filterCategories={m.filterCategories}
              setFilterCategories={m.setFilterCategories}
              filterGrades={m.filterGrades}
              setFilterGrades={m.setFilterGrades}
              filterWorkers={m.filterWorkers}
              setFilterWorkers={m.setFilterWorkers}
              filterProduct={m.filterProduct}
              setFilterProduct={m.setFilterProduct}
              shownCount={m.filtered.length}
              totalCount={m.mergedAll.length}
            />
          </div>

          <BaleComparisonTable m={m} />
        </>
      )}
    </div>
  );
}

function BaleDifferenceSection({ m }: { m: ReturnType<typeof useProductionComparisonModel> }) {
  const { t } = useModuleTranslation(factoryProductionCatalog);
  return (
    <StatCard
      title={t("factory-production.baleDifference")}
      value={(m.baleDiff > 0 ? "+" : "") + formatNumber(m.baleDiff)}
      hint={t("factory-production.vs2", {
        labelA: String(m.labelA),
        labelB: String(m.labelB),
        value: String(m.totalBBales > 0 ? " · " + ((m.baleDiff / m.totalBBales) * 100).toFixed(1) + "%" : ""),
      })}
      tone="success"
      icon={<Package className="h-5 w-5" />}
      valueTone={signTone(m.baleDiff)}
    />
  );
}
