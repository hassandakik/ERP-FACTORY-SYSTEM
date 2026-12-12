// Extracted from ./ProductionTabPanel.tsx to keep that module under the source-size cap.
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Filter, FlaskConical, Minus, PackageCheck, Scale, Trash2, TrendingDown, TrendingUp } from "lucide-react";
import { fmtKg } from "../utils";
import { useCompactDisplayUsdFormatter } from "@/hooks/use-display-usd-formatter";
import { StatRow } from "./StatRow";
import { BalanceOnTableCostRows } from "./BalanceOnTableCostRows";
import { SkeletonBox } from "./SkeletonBox";
import { ProductionExperimentalRate } from "./ProductionExperimentalRate";
import { useProductionTabPanelState } from "./useProductionTabPanelState";
export { useProductionTabPanelState } from "./useProductionTabPanelState";

type ProductionPanelProps = Pick<
  ReturnType<typeof useProductionTabPanelState>,
  "costsHidden" | "data" | "isLoading" | "isOwner" | "valuationMode"
>;

export function ProductionTabPanelSection(props: ProductionPanelProps) {
  return (
    <div className="production-premium-kpis grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3">
      <OriginalBatchesCard {...props} />
      <BalesProducedCard {...props} />
      <WipersGarbageCard {...props} />
      <BalanceOnTableCard {...props} />
    </div>
  );
}

function OriginalBatchesCard({
  costsHidden,
  data,
  isLoading,
}: Pick<ProductionPanelProps, "costsHidden" | "data" | "isLoading">) {
  const fmtMoney = useCompactDisplayUsdFormatter();
  const fmtRate = (value: number) => fmtMoney(value, 3, 4);
  return (
    <Card
      className="border-warning-soft-border bg-amber-50/60 dark:bg-amber-950/20"
      data-testid="card-original-batches"
    >
      <CardHeader className="flex flex-row items-center justify-between gap-1 space-y-0 pb-2">
        <CardTitle className="text-xs font-bold uppercase tracking-wide text-warning-soft-foreground flex items-center gap-1.5">
          <FlaskConical className="h-3.5 w-3.5" />
          Original Batches
        </CardTitle>
        {!isLoading && data && (
          <Badge
            variant="secondary"
            className="text-xs bg-warning-soft text-warning-soft-foreground no-default-active-elevate"
          >
            {data.rawMaterial.totalBatches} {data.rawMaterial.totalBatches === 1 ? "batch" : "batches"}
          </Badge>
        )}
      </CardHeader>
      <CardContent className="pt-0 space-y-0.5">
        {isLoading ? (
          <SkeletonBox />
        ) : (
          <>
            <StatRow label="Weight" value={fmtKg(data?.rawMaterial.totalWeightKg ?? 0)} />
            {!costsHidden && (
              <>
                <StatRow label="Batch Rate" value={fmtRate(data?.rawMaterial.blendedCostPerKg ?? 0)} sub="per kg" />
                <StatRow label="Value" value={fmtMoney(data?.rawMaterial.totalCost ?? 0)} />
              </>
            )}
          </>
        )}
      </CardContent>
    </Card>
  );
}

function ProductionRateDisplay({ data, valuationMode }: Pick<ProductionPanelProps, "data" | "valuationMode">) {
  const fmtMoney = useCompactDisplayUsdFormatter();
  const fmtRate = (value: number) => fmtMoney(value, 3, 4);
  // Match the "Productions" KG shown in the weight breakdown (bales + wipers/garbage).
  // Only the displayed per-KG rate changes; the value and weight totals stay untouched.
  const kg = (data?.production.totalWeightKg ?? 0) + (data?.wipersGarbage.totalWeightKg ?? 0);
  const val = data?.production.totalValue ?? 0;
  const rate = kg > 0 ? val / kg : 0;
  return (
    <div className="flex flex-col items-center justify-center py-3 mt-1 border-t border-blue-200 dark:border-blue-800/40">
      <span className="text-xs font-semibold uppercase tracking-widest text-muted-foreground mb-0.5">
        {valuationMode === "selling" ? "Selling / kg" : "Cost / kg"}
      </span>
      <span className="text-3xl font-extrabold text-blue-600 dark:text-blue-400 tabular-nums">{fmtRate(rate)}</span>
    </div>
  );
}

function BalesProducedCard({
  costsHidden,
  data,
  isLoading,
  isOwner,
  valuationMode,
}: Pick<ProductionPanelProps, "costsHidden" | "data" | "isLoading" | "isOwner" | "valuationMode">) {
  const fmtMoney = useCompactDisplayUsdFormatter();
  return (
    <Card
      className="border-blue-200 dark:border-blue-800/50 bg-blue-50/60 dark:bg-blue-950/20"
      data-testid="card-bales-produced"
    >
      <CardHeader className="flex flex-row items-center justify-between gap-1 space-y-0 pb-2">
        <CardTitle className="text-xs font-bold uppercase tracking-wide text-blue-700 dark:text-blue-400 flex items-center gap-1.5">
          <PackageCheck className="h-3.5 w-3.5" />
          Bales Produced
        </CardTitle>
        {!isLoading && data && (
          <Badge variant="info" className="text-xs no-default-active-elevate">
            QTY
          </Badge>
        )}
      </CardHeader>
      <CardContent className="pt-0 space-y-0.5">
        {isLoading ? (
          <SkeletonBox />
        ) : (
          <>
            <div className="flex items-center justify-between py-1">
              <span className="text-xs font-semibold uppercase tracking-wide text-muted-foreground"># Bales</span>
              <span className="text-sm font-bold">{data?.production.totalBales ?? 0}</span>
            </div>
            <StatRow label="Weight" value={fmtKg(data?.production.totalWeightKg ?? 0)} />
            {!costsHidden && (!isOwner || valuationMode === "cost") && (
              <>
                <StatRow
                  label={valuationMode === "selling" ? "Selling Value" : "Cost Value"}
                  value={fmtMoney(data?.production.totalValue ?? 0)}
                />
                {/* Big rate display */}
                <ProductionRateDisplay data={data} valuationMode={valuationMode} />
                {data && data.valuationMode === valuationMode && <ProductionExperimentalRate data={data} />}
              </>
            )}
          </>
        )}
      </CardContent>
    </Card>
  );
}

function WasteInputPercentage({ data }: Pick<ProductionPanelProps, "data">) {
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
    <div className="flex flex-col items-center justify-center py-3 mt-1 border-t border-destructive-soft-border">
      <span className="text-xs font-semibold uppercase tracking-widest text-muted-foreground mb-0.5">% of Input</span>
      <span className={`text-3xl font-extrabold tabular-nums ${color}`} data-testid="text-wg-pct">
        {pct.toFixed(1)}%
      </span>
    </div>
  );
}

function WipersGarbageCard({
  costsHidden,
  data,
  isLoading,
  valuationMode,
}: Pick<ProductionPanelProps, "costsHidden" | "data" | "isLoading" | "valuationMode">) {
  const fmtMoney = useCompactDisplayUsdFormatter();
  return (
    <Card className="border-destructive-soft-border bg-red-50/60 dark:bg-red-950/20" data-testid="card-wipers-garbage">
      <CardHeader className="flex flex-row items-center justify-between gap-1 space-y-0 pb-2">
        <CardTitle className="text-xs font-bold uppercase tracking-wide text-destructive-soft-foreground flex items-center gap-1.5">
          <Trash2 className="h-3.5 w-3.5" />
          Wipers &amp; Garbage
        </CardTitle>
        {!isLoading && data && (
          <Badge
            variant="secondary"
            className="text-xs bg-destructive-soft text-destructive-soft-foreground no-default-active-elevate"
          >
            QTY
          </Badge>
        )}
      </CardHeader>
      <CardContent className="pt-0 space-y-0.5">
        {isLoading ? (
          <SkeletonBox />
        ) : (
          <>
            <WasteQuantityRows data={data} />
            {!costsHidden && (
              <StatRow
                label={valuationMode === "selling" ? "Selling Value" : "Cost Value"}
                value={fmtMoney(data?.wipersGarbage.totalValue ?? 0)}
              />
            )}
            <div className="mt-2 pt-2 border-t border-destructive-soft-border flex items-center justify-between">
              <span className="text-xs font-bold uppercase tracking-wide text-destructive-soft-foreground">
                Total Wiper + Garbage
              </span>
              <span className="text-sm font-extrabold tabular-nums">
                {(data?.wipersGarbage.totalWipersQty ?? 0) + (data?.wipersGarbage.totalGarbageQty ?? 0)}
                <span className="text-xs font-normal text-muted-foreground ms-3">
                  {fmtKg(data?.wipersGarbage.totalWeightKg ?? 0)}
                </span>
              </span>
            </div>
            <WasteInputPercentage data={data} />
          </>
        )}
      </CardContent>
    </Card>
  );
}

function BalanceOnTableCard({
  costsHidden,
  data,
  isLoading,
}: Pick<ProductionPanelProps, "costsHidden" | "data" | "isLoading">) {
  return (
    <Card
      className="min-w-0 border-violet-200 dark:border-violet-800/50 bg-violet-50/60 dark:bg-violet-950/20"
      data-testid="card-balance-on-table"
    >
      <CardHeader className="flex flex-row items-center justify-between gap-1 space-y-0 pb-2">
        <CardTitle className="text-xs font-bold uppercase tracking-wide text-violet-700 dark:text-violet-400 flex items-center gap-1.5">
          <Scale className="h-3.5 w-3.5" />
          Overall Balance on Table
        </CardTitle>
      </CardHeader>
      <CardContent className="pt-0 space-y-2">
        {isLoading ? (
          <SkeletonBox />
        ) : (
          <>
            <div className="space-y-0.5" data-testid="section-overall-balance-on-table">
              <StatRow label="Weight" value={fmtKg(data?.balanceOnTable.weightKg ?? 0)} />
              {!costsHidden && (
                <BalanceOnTableCostRows balance={data?.balanceOnTable} running={data?.runningTableBalance} />
              )}
            </div>
            <FilteredTableBalance costsHidden={costsHidden} data={data} />
          </>
        )}
      </CardContent>
    </Card>
  );
}

function WasteQuantityRows({ data }: Pick<ProductionPanelProps, "data">) {
  return (
    <>
      <div className="flex items-center justify-between py-1">
        <span className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Wipers</span>
        <span className="text-sm font-bold">
          <span className="font-bold">{data?.wipersGarbage.totalWipersQty ?? 0}</span>
          <span className="text-xs font-normal text-muted-foreground ms-3">
            {fmtKg(data?.wipersGarbage.totalWipersKg ?? 0)}
          </span>
        </span>
      </div>
      <div className="flex items-center justify-between py-1">
        <span className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Garbage</span>
        <span className="text-sm font-bold flex items-center gap-2">
          <span className="font-bold">{data?.wipersGarbage.totalGarbageQty ?? 0}</span>
          <span className="text-xs font-normal text-muted-foreground">
            {fmtKg(data?.wipersGarbage.totalGarbageKg ?? 0)}
          </span>
        </span>
      </div>
    </>
  );
}

function FilteredTableBalance({ costsHidden, data }: Pick<ProductionPanelProps, "costsHidden" | "data">) {
  const fmtMoney = useCompactDisplayUsdFormatter();
  const fmtRate = (value: number) => fmtMoney(value, 3, 4);
  return (
    <div
      className="space-y-0.5 border-t border-violet-200 dark:border-violet-800/50 pt-2"
      data-testid="card-filtered-balance-on-table"
    >
      <div className="flex items-center gap-1 text-[11px] font-bold uppercase tracking-wide text-teal-700 dark:text-teal-400">
        <Filter className="h-3 w-3 shrink-0" />
        Filtered Balance on Table
        <FilteredBalanceDirection data={data} />
      </div>
      <StatRow label="Weight" value={fmtKg(data?.filteredBalanceOnTable?.weightKg ?? 0)} />
      {!costsHidden && (
        <>
          <StatRow label="Period Batch Rate" value={fmtRate(data?.filteredBalanceOnTable?.costPerKg ?? 0)} />
          <StatRow label="Value" value={fmtMoney(data?.filteredBalanceOnTable?.value ?? 0)} />
        </>
      )}
      <div className="truncate text-[10px] text-muted-foreground">
        {data?.from && data?.to ? `${data.from} – ${data.to}` : "All Time"}
      </div>
    </div>
  );
}

function FilteredBalanceDirection({ data }: Pick<ProductionPanelProps, "data">) {
  return (
    <span className="ms-auto text-muted-foreground" title={data?.filteredBalanceOnTable?.direction}>
      {data?.filteredBalanceOnTable?.direction === "decrease" ? (
        <TrendingDown className="h-3.5 w-3.5 text-destructive-soft-foreground" />
      ) : data?.filteredBalanceOnTable?.direction === "increase" ? (
        <TrendingUp className="h-3.5 w-3.5 text-success-soft-foreground" />
      ) : (
        <Minus className="h-3.5 w-3.5" />
      )}
    </span>
  );
}
