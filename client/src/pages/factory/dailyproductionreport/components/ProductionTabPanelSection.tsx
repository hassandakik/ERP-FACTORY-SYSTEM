// Extracted from ./ProductionTabPanel.tsx to keep that module under the source-size cap.
import { formatKg } from "@/lib/format";
import { Minus, TrendingDown, TrendingUp } from "lucide-react";
import { SURFACE_CLASS } from "@/components/pageLook";
import { useCompactDisplayUsdFormatter } from "@/hooks/use-display-usd-formatter";
import { cn } from "@/lib/utils";
import { StatRow } from "./StatRow";
import { BalanceOnTableCostRows } from "./BalanceOnTableCostRows";
import { type ProductionPanelProps, BalesProducedCard } from "./BalesProducedCard";
import { ProductionFigure } from "./ProductionFigure";
import { FIGURE_GRID_CLASS } from "./productionLook";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryProductionCatalog } from "@/i18n/catalog/factory-production";
export { useProductionTabPanelState } from "./useProductionTabPanelState";

type FigureProps = Pick<ProductionPanelProps, "costsHidden" | "data" | "isLoading">;

/** What went in, what came out, what was wasted and what is left, side by side. */
export function ProductionTabPanelSection(props: ProductionPanelProps) {
  return (
    <div className={SURFACE_CLASS}>
      <div className={cn(FIGURE_GRID_CLASS, "grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5")}>
        <OriginalBatchesCard {...props} />
        <BalesProducedCard {...props} />
        <WipersGarbageCard {...props} />
        <BalanceOnTableCard {...props} />
        <FilteredTableBalance {...props} />
      </div>
    </div>
  );
}

function OriginalBatchesCard({ costsHidden, data, isLoading }: FigureProps) {
  const { t } = useModuleTranslation(factoryProductionCatalog);
  const fmtMoney = useCompactDisplayUsdFormatter();
  return (
    <ProductionFigure
      title={t("factory-production.originalBatches")}
      value={formatKg(data?.rawMaterial.totalWeightKg ?? 0)}
      note={data && t("factory-production.mixBatchCount", { count: data.rawMaterial.totalBatches })}
      isLoading={isLoading}
      testId="card-original-batches"
    >
      {!costsHidden && (
        <>
          <StatRow
            label={t("factory-production.batchRate")}
            value={fmtMoney(data?.rawMaterial.blendedCostPerKg ?? 0, 3, 4)}
            sub={t("factory-production.perKg")}
          />
          <StatRow label={t("factory-production.value")} value={fmtMoney(data?.rawMaterial.totalCost ?? 0)} />
        </>
      )}
    </ProductionFigure>
  );
}

function WasteInputPercentage({ data }: Pick<ProductionPanelProps, "data">) {
  const { t } = useModuleTranslation(factoryProductionCatalog);
  const wgKg = data?.wipersGarbage.totalWeightKg ?? 0;
  const rawKg = data?.rawMaterial.totalWeightKg ?? 0;
  const pct = rawKg > 0 ? (wgKg / rawKg) * 100 : 0;
  const color =
    pct > 10
      ? "text-destructive-soft-foreground"
      : pct > 5
        ? "text-warning-soft-foreground"
        : "text-success-soft-foreground";
  return (
    <StatRow
      label={t("factory-production.ofInput")}
      value={
        <span className={cn("font-semibold", color)} data-testid="text-wg-pct">
          {pct.toFixed(1)}%
        </span>
      }
    />
  );
}

function WipersGarbageCard({
  costsHidden,
  data,
  isLoading,
  valuationMode,
}: FigureProps & Pick<ProductionPanelProps, "valuationMode">) {
  const { t } = useModuleTranslation(factoryProductionCatalog);
  const fmtMoney = useCompactDisplayUsdFormatter();
  const waste = data?.wipersGarbage;
  const totalQty = (waste?.totalWipersQty ?? 0) + (waste?.totalGarbageQty ?? 0);
  return (
    <ProductionFigure
      title={t("factory-production.wipersGarbage2")}
      value={formatKg(waste?.totalWeightKg ?? 0)}
      note={t("factory-production.totalBales", { totalQty: String(totalQty) })}
      isLoading={isLoading}
      testId="card-wipers-garbage"
    >
      <WasteInputPercentage data={data} />
      <WasteQuantityRows data={data} />
      {!costsHidden && (
        <StatRow
          label={valuationMode === "selling" ? t("factory-production.sellingValue") : t("factory-production.costValue")}
          value={fmtMoney(waste?.totalValue ?? 0)}
        />
      )}
    </ProductionFigure>
  );
}

function WasteQuantityRows({ data }: Pick<ProductionPanelProps, "data">) {
  const { t } = useModuleTranslation(factoryProductionCatalog);
  const waste = data?.wipersGarbage;
  return (
    <>
      <StatRow
        label={t("factory-production.wipers")}
        value={waste?.totalWipersQty ?? 0}
        sub={formatKg(waste?.totalWipersKg ?? 0)}
      />
      <StatRow
        label={t("factory-production.garbage")}
        value={waste?.totalGarbageQty ?? 0}
        sub={formatKg(waste?.totalGarbageKg ?? 0)}
      />
    </>
  );
}

function BalanceOnTableCard({ costsHidden, data, isLoading }: FigureProps) {
  const { t } = useModuleTranslation(factoryProductionCatalog);
  return (
    <ProductionFigure
      title={t("factory-production.overallBalanceOnTable3")}
      value={formatKg(data?.balanceOnTable.weightKg ?? 0)}
      isLoading={isLoading}
      testId="card-balance-on-table"
    >
      {!costsHidden && <BalanceOnTableCostRows balance={data?.balanceOnTable} />}
    </ProductionFigure>
  );
}

function FilteredTableBalance({ costsHidden, data, isLoading }: FigureProps) {
  const { t } = useModuleTranslation(factoryProductionCatalog);
  const fmtMoney = useCompactDisplayUsdFormatter();
  const balance = data?.filteredBalanceOnTable;
  return (
    <ProductionFigure
      title={t("factory-production.filteredBalanceOnTable")}
      value={
        <span className="flex items-center gap-2">
          {formatKg(balance?.weightKg ?? 0)}
          <FilteredBalanceDirection data={data} />
        </span>
      }
      note={data?.from && data?.to ? `${data.from} – ${data.to}` : t("factory-production.allTime")}
      isLoading={isLoading}
      testId="card-filtered-balance-on-table"
    >
      {!costsHidden && (
        <>
          <StatRow label={t("factory-production.periodBatchRate")} value={fmtMoney(balance?.costPerKg ?? 0, 3, 4)} />
          <StatRow label={t("factory-production.value")} value={fmtMoney(balance?.value ?? 0)} />
        </>
      )}
    </ProductionFigure>
  );
}

function FilteredBalanceDirection({ data }: Pick<ProductionPanelProps, "data">) {
  const direction = data?.filteredBalanceOnTable?.direction;
  return (
    <span className="text-muted-foreground" title={direction}>
      {direction === "decrease" ? (
        <TrendingDown className="h-4 w-4 text-destructive-soft-foreground" />
      ) : direction === "increase" ? (
        <TrendingUp className="h-4 w-4 text-success-soft-foreground" />
      ) : (
        <Minus className="h-4 w-4" />
      )}
    </span>
  );
}
