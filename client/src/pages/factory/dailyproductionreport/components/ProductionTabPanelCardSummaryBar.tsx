import { useCompany } from "@/contexts/CompanyContext";
import { defineLoadedTableColumns } from "@/hooks/useLoadedTableColumnMenus";
import { useToolbarColumnRules } from "@/pages/stock-ledger/useToolbarColumnRules";
// Extracted from ./ProductionTabPanel.tsx to keep that module under the source-size cap.
import { Card, CardContent } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { FlaskConical, Minus, TrendingDown, TrendingUp } from "lucide-react";
import { fmtKg } from "../utils";
import { useCompactDisplayUsdFormatter, useDisplayUsdNumberFormatter } from "@/hooks/use-display-usd-formatter";
import { ExpandableCard } from "./ExpandableCard";
import {
  getProductionSummaryFormulas,
  ProductionSummaryFormulaScope,
  ProductionSummaryMetric,
} from "./ProductionSummaryMetric";
import { useProductionTabPanelState } from "./ProductionTabPanelSection";

export function ProductionTabPanelCardSummaryBar({
  data,
  isLoading,
  isOwner,
  productionProfitMarginPct,
  productionProfitValue,
  showMoneySummary,
  valuationMode,
}: Pick<
  ReturnType<typeof useProductionTabPanelState>,
  | "data"
  | "isLoading"
  | "isOwner"
  | "productionProfitMarginPct"
  | "productionProfitValue"
  | "showMoneySummary"
  | "valuationMode"
>) {
  const money = useCompactDisplayUsdFormatter();
  const formulas = getProductionSummaryFormulas(data, valuationMode, productionProfitValue, productionProfitMarginPct, {
    money,
    rate: (value) => money(value, 0, 10),
  });
  return (
    <ProductionSummaryFormulaScope>
      <Card data-testid="card-summary-bar">
        <CardContent className="py-3 px-4">
          {isLoading ? (
            <div className="flex gap-6 flex-wrap">
              <Skeleton className="h-5 w-40" />
              <Skeleton className="h-5 w-40" />
              <Skeleton className="h-5 w-40" />
            </div>
          ) : (
            <div className="flex flex-col gap-2">
              {/* Row 1 — money summary */}
              {showMoneySummary && (
                <ProductionMoneySummary
                  {...{ isOwner, productionProfitMarginPct, productionProfitValue, valuationMode, formulas }}
                />
              )}

              {showMoneySummary && data && data.summary.missingSellingPriceBales > 0 && (
                <p role="status" className="text-sm font-medium text-amber-700 dark:text-amber-300">
                  Missing selling prices for {data.summary.missingSellingPriceBales}{" "}
                  {data.summary.missingSellingPriceBales === 1 ? "bale" : "bales"}. Selling value may be incomplete.
                </p>
              )}

              {/* Row 2 — weight breakdown */}
              <ProductionWeightSummary data={data} showMoneySummary={showMoneySummary} formulas={formulas} />
            </div>
          )}
        </CardContent>
      </Card>
    </ProductionSummaryFormulaScope>
  );
}

type SummaryState = ReturnType<typeof useProductionTabPanelState>;
type SummaryFormulas = ReturnType<typeof getProductionSummaryFormulas>;

function ProductionMoneySummary({
  isOwner,
  productionProfitMarginPct,
  productionProfitValue,
  valuationMode,
  formulas,
}: Pick<SummaryState, "isOwner" | "productionProfitMarginPct" | "productionProfitValue" | "valuationMode"> & {
  formulas: SummaryFormulas;
}) {
  return (
    <div className="production-premium-metrics">
      {!isOwner && (
        <div className="flex items-center gap-2">
          <span className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
            {valuationMode === "selling" ? "Selling Value" : "Cost Value"}
          </span>
          <ProductionSummaryMetric
            className="text-base font-bold text-blue-600 dark:text-blue-400"
            testId="text-production-value"
            formula={formulas.value}
          >
            {formulas.value.result}
          </ProductionSummaryMetric>
        </div>
      )}
      {!isOwner && (
        <>
          <div className="w-px h-5 bg-border" />
          <div className="flex items-center gap-2">
            <span className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Weight Cost</span>
            <ProductionSummaryMetric
              className="text-base font-bold"
              testId="text-weight-cost"
              formula={formulas.weightCost}
            >
              {formulas.weightCost.result}
            </ProductionSummaryMetric>
          </div>
          <div className="w-px h-5 bg-border" />
          <ProductionProfitMetric productionProfitValue={productionProfitValue} formula={formulas.profit} />
          <div className="w-px h-5 bg-border" />
          <div className="flex items-center gap-2">
            <span className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Margin</span>
            <ProductionSummaryMetric
              className="text-base font-bold tabular-nums"
              testId="text-profit-margin"
              formula={formulas.margin}
            >
              {productionProfitMarginPct.toFixed(1)}%
            </ProductionSummaryMetric>
          </div>
        </>
      )}
    </div>
  );
}

function ProductionProfitMetric({
  productionProfitValue,
  formula,
}: {
  productionProfitValue: number;
  formula: SummaryFormulas["profit"];
}) {
  return (
    <div className="flex items-center gap-2">
      <span className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Profit</span>
      <ProductionSummaryMetric
        className={`text-base font-bold px-3 py-0.5 rounded-md ${
          productionProfitValue > 0
            ? "bg-success-soft text-success-soft-foreground"
            : productionProfitValue < 0
              ? "bg-destructive-soft text-destructive-soft-foreground"
              : "bg-muted text-muted-foreground"
        }`}
        testId="text-profit-value"
        formula={formula}
      >
        {productionProfitValue > 0 ? "+" : ""}
        {formula.result}
      </ProductionSummaryMetric>
      {productionProfitValue > 0 ? (
        <TrendingUp className="h-4 w-4 text-success-soft-foreground" />
      ) : productionProfitValue === 0 ? (
        <Minus className="h-4 w-4 text-muted-foreground" />
      ) : (
        <TrendingDown className="h-4 w-4 text-destructive-soft-foreground" />
      )}
    </div>
  );
}

function ProductionWeightSummary({
  data,
  showMoneySummary,
  formulas,
}: Pick<SummaryState, "data" | "showMoneySummary"> & {
  formulas: SummaryFormulas;
}) {
  const origKg = data?.rawMaterial.totalWeightKg ?? 0;
  const productionsKg = (data?.production.totalWeightKg ?? 0) + (data?.wipersGarbage.totalWeightKg ?? 0);
  // Total = Productions − Original Batches (material consumed → finished goods + waste)
  const totalKg = productionsKg - origKg;
  const isPositive = totalKg >= 0;
  return (
    <div
      className={
        showMoneySummary
          ? "production-premium-weights flex flex-wrap items-center gap-5 pt-2 border-t border-border"
          : "production-premium-weights flex flex-wrap items-center gap-5"
      }
    >
      <div className="flex items-center gap-2">
        <span className="text-sm font-semibold text-muted-foreground">Productions</span>
        <ProductionSummaryMetric
          className="text-base font-bold"
          testId="text-weight-productions"
          formula={formulas.productions}
        >
          {fmtKg(productionsKg)}
        </ProductionSummaryMetric>
      </div>
      <span className="text-muted-foreground text-base font-semibold">&#8722;</span>
      <div className="flex items-center gap-2">
        <span className="text-sm font-semibold text-muted-foreground">Original Batches</span>
        <ProductionSummaryMetric
          className="text-base font-bold"
          testId="text-weight-batches"
          formula={formulas.batches}
        >
          {fmtKg(origKg)}
        </ProductionSummaryMetric>
      </div>
      <span className="text-muted-foreground text-base font-semibold">=</span>
      <div className="flex items-center gap-2">
        <span className="text-sm font-semibold text-muted-foreground">Total</span>
        <ProductionSummaryMetric
          className={`text-base font-bold ${isPositive ? "text-success-soft-foreground" : "text-destructive-soft-foreground"}`}
          testId="text-weight-total"
          formula={formulas.total}
        >
          {fmtKg(totalKg)}
        </ProductionSummaryMetric>
      </div>
    </div>
  );
}

type MixRow = NonNullable<ReturnType<typeof useProductionTabPanelState>["data"]>["rawMaterial"]["batches"][number];
const batchColumns = defineLoadedTableColumns(
  ["code", "name", "date", "weight"] as const,
  { code: "Batch Code", name: "Name", date: "Date", weight: "Weight (kg)" },
  { code: "text", name: "text", date: "date", weight: "number" },
  {
    code: (r: MixRow) => r.batchCode,
    name: (r: MixRow) => r.name,
    date: (r: MixRow) => (r.batchDate || r.createdAt)?.slice(0, 10) || null,
    weight: (r: MixRow) => r.totalWeightKg,
  }
);

export function ProductionTabPanelExpandableCardSection({
  costsHidden,
  data,
  isLoading,
  setSelectedMixBatchId,
}: Pick<
  ReturnType<typeof useProductionTabPanelState>,
  "costsHidden" | "data" | "isLoading" | "setSelectedMixBatchId"
>) {
  const fmtMoney = useCompactDisplayUsdFormatter();
  const { selectedCompany } = useCompany();
  const rules = useToolbarColumnRules(
    isLoading ? [] : (data?.rawMaterial.batches ?? []),
    batchColumns,
    JSON.stringify([
      selectedCompany?.id,
      selectedCompany?.role,
      data?.from,
      data?.to,
      data?.valuationMode,
      costsHidden,
    ]),
    "production-overview-batches",
    "Mix batch filters"
  );
  return (
    <ExpandableCard
      title="Mix Batches"
      badge={
        isLoading
          ? undefined
          : `${data?.rawMaterial.totalBatches ?? 0} ${(data?.rawMaterial.totalBatches ?? 0) === 1 ? "batch" : "batches"}`
      }
      icon={FlaskConical}
      testId="card-mix-breakdown"
    >
      {isLoading ? (
        <div className="space-y-2">
          {[...Array(3)].map((_, i) => (
            <Skeleton key={i} className="h-8 w-full" />
          ))}
        </div>
      ) : !data || data.rawMaterial.batches.length === 0 ? (
        <p className="text-center text-muted-foreground py-6 text-sm">No mix batches in this period</p>
      ) : (
        <div className="table-responsive">
          {rules.controls}
          {rules.noMatches && <p className="text-sm text-muted-foreground">No batches match the column filters.</p>}
          <Table mobileLayout="cards">
            <TableHeader>
              <TableRow>
                <TableHead>Batch Code</TableHead>
                <TableHead>Name</TableHead>
                <TableHead>Date</TableHead>
                <TableHead className="text-end">Weight (kg)</TableHead>
                {!costsHidden && <TableHead className="text-end">Cost / kg</TableHead>}
                {!costsHidden && <TableHead className="text-end">Total Cost</TableHead>}
              </TableRow>
            </TableHeader>
            <TableBody>
              {rules.filteredRows.map((b) => (
                <ProductionMixBatchRow
                  key={b.id}
                  batch={b}
                  costsHidden={costsHidden}
                  setSelectedMixBatchId={setSelectedMixBatchId}
                />
              ))}
            </TableBody>
            <tfoot>
              <tr className="border-t-2">
                <td colSpan={3} className="px-4 py-2 text-sm font-semibold text-muted-foreground">
                  Totals
                </td>
                <td className="px-4 py-2 text-end font-mono font-bold">
                  {fmtKg(data?.rawMaterial.totalWeightKg ?? 0)}
                </td>
                {!costsHidden && <td />}
                {!costsHidden && (
                  <td className="px-4 py-2 text-end font-mono font-bold">
                    {fmtMoney(data?.rawMaterial.totalCost ?? 0)}
                  </td>
                )}
              </tr>
            </tfoot>
          </Table>
        </div>
      )}
    </ExpandableCard>
  );
}

function ProductionMixBatchRow({
  batch: b,
  costsHidden,
  setSelectedMixBatchId,
}: Pick<SummaryState, "costsHidden" | "setSelectedMixBatchId"> & { batch: MixRow }) {
  const fmtMoney = useCompactDisplayUsdFormatter();
  const fmtUnitRate = useDisplayUsdNumberFormatter(false);
  return (
    <TableRow
      data-testid={`row-batch-${b.id}`}
      className="cursor-pointer hover:bg-muted/50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary"
      role="button"
      tabIndex={0}
      aria-label={`View mix batch ${b.batchCode} details`}
      onClick={() => setSelectedMixBatchId(b.id)}
      onKeyDown={(event) => {
        if (event.key === "Enter" || event.key === " ") {
          event.preventDefault();
          setSelectedMixBatchId(b.id);
        }
      }}
    >
      <TableCell className="font-mono text-sm text-primary hover:underline">{b.batchCode}</TableCell>
      <TableCell className="text-sm text-muted-foreground">{b.name || "—"}</TableCell>
      <TableCell className="text-sm text-muted-foreground">{b.batchDate || b.createdAt?.slice(0, 10) || "—"}</TableCell>
      <TableCell className="text-end font-mono text-sm">{fmtKg(parseFloat(b.totalWeightKg))}</TableCell>
      {!costsHidden && (
        <TableCell className="text-end font-mono text-sm">{fmtUnitRate(Number(b.costPerKg || 0), 4)}</TableCell>
      )}
      {!costsHidden && (
        <TableCell className="text-end font-mono font-semibold">{fmtMoney(parseFloat(b.totalCost))}</TableCell>
      )}
    </TableRow>
  );
}
