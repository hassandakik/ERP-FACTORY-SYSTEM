import { formatKg } from "@/lib/format";
import { useMemo, type ReactNode } from "react";
import { useCompany } from "@/contexts/CompanyContext";
import { defineLoadedTableColumns, useLoadedTableColumnMenus } from "@/hooks/useLoadedTableColumnMenus";
import { FilteredNote } from "@/pages/stock-ledger/columnFilterParts";
// Extracted from ./ProductionTabPanel.tsx to keep that module under the source-size cap.
import { Card, CardContent } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { FlaskConical } from "lucide-react";
import { useCompactDisplayUsdFormatter, useDisplayUsdNumberFormatter } from "@/hooks/use-display-usd-formatter";
import { ExpandableCard } from "./ExpandableCard";
import {
  getProductionSummaryFormulas,
  ProductionSummaryFormulaScope,
  ProductionSummaryMetric,
} from "./ProductionSummaryMetric";
import { useProductionTabPanelState } from "./ProductionTabPanelSection";
import { type SummaryState, type SummaryFormulas, ProductionMoneySummary } from "./ProductionMoneySummary";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryProductionCatalog, factoryProductionText } from "@/i18n/catalog/factory-production";
import { DataTable, type DataTableColumnInput } from "@/components/ui/data-table";
import { sumRows } from "@/lib/sumRows";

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
  const { tNode } = useModuleTranslation(factoryProductionCatalog);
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
                <p role="status" className="text-sm font-medium text-warning-soft-foreground">
                  {tNode("factory-production.missingSellingPricesFor", {
                    count: Number(data.summary.missingSellingPriceBales),
                    missingSellingPriceBales: data.summary.missingSellingPriceBales,
                  })}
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

function ProductionWeightSummary({
  data,
  showMoneySummary,
  formulas,
}: Pick<SummaryState, "data" | "showMoneySummary"> & {
  formulas: SummaryFormulas;
}) {
  const { t } = useModuleTranslation(factoryProductionCatalog);
  const origKg = data?.rawMaterial.totalWeightKg ?? 0;
  const productionsKg = (data?.production.totalWeightKg ?? 0) + (data?.wipersGarbage.totalWeightKg ?? 0);
  // Total = Productions − Original Batches (material consumed → finished goods + waste)
  const totalKg = productionsKg - origKg;
  const isPositive = totalKg >= 0;
  return (
    <div className={`flex flex-wrap items-center gap-x-4 gap-y-2 ${showMoneySummary ? "border-t pt-3" : ""}`}>
      <div className="flex flex-wrap items-baseline gap-2">
        <span className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
          {t("factory-production.productions")}
        </span>
        <ProductionSummaryMetric
          className="text-lg font-extrabold tabular-nums sm:text-xl"
          testId="text-weight-productions"
          formula={formulas.productions}
        >
          {formatKg(productionsKg)}
        </ProductionSummaryMetric>
      </div>
      <span className="text-muted-foreground text-base font-semibold">&#8722;</span>
      <div className="flex flex-wrap items-baseline gap-2">
        <span className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
          {t("factory-production.originalBatches")}
        </span>
        <ProductionSummaryMetric
          className="text-lg font-extrabold tabular-nums sm:text-xl"
          testId="text-weight-batches"
          formula={formulas.batches}
        >
          {formatKg(origKg)}
        </ProductionSummaryMetric>
      </div>
      <span className="text-muted-foreground text-base font-semibold">=</span>
      <div className="flex flex-wrap items-baseline gap-2">
        <span className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
          {t("factory-production.total")}
        </span>
        <ProductionSummaryMetric
          className={`text-lg font-extrabold tabular-nums sm:text-xl ${isPositive ? "text-success-soft-foreground" : "text-destructive-soft-foreground"}`}
          testId="text-weight-total"
          formula={formulas.total}
        >
          {formatKg(totalKg)}
        </ProductionSummaryMetric>
      </div>
    </div>
  );
}

type MixRow = NonNullable<ReturnType<typeof useProductionTabPanelState>["data"]>["rawMaterial"]["batches"][number];
const batchColumns = (costsHidden: boolean) =>
  defineLoadedTableColumns(
    ["code", "name", "date", "weight", "rate", "cost"] as const,
    {
      code: factoryProductionText("factory-production.batchCode"),
      name: factoryProductionText("factory-production.name"),
      date: factoryProductionText("factory-production.date"),
      weight: factoryProductionText("factory-production.weightKg2"),
      rate: factoryProductionText("factory-production.costKg"),
      cost: factoryProductionText("factory-production.totalCost"),
    },
    { code: "text", name: "text", date: "date", weight: "number", rate: "number", cost: "number" },
    {
      rate: (r: MixRow) => (costsHidden ? null : String(r.costPerKg)),
      cost: (r: MixRow) => (costsHidden ? null : String(r.totalCost)),
      code: (r: MixRow) => r.batchCode,
      name: (r: MixRow) => r.name,
      date: (r: MixRow) => (r.batchDate || r.createdAt)?.slice(0, 10) || null,
      weight: (r: MixRow) => r.totalWeightKg,
    }
  );

type ProductionTabPanelExpandableCardSectionProps = Pick<
  ReturnType<typeof useProductionTabPanelState>,
  "costsHidden" | "data" | "isLoading" | "setSelectedMixBatchId"
>;

export function ProductionTabPanelExpandableCardSection({
  costsHidden,
  data,
  isLoading,
  setSelectedMixBatchId,
}: ProductionTabPanelExpandableCardSectionProps) {
  const { t } = useModuleTranslation(factoryProductionCatalog);
  const money = { total: useCompactDisplayUsdFormatter(), rate: useDisplayUsdNumberFormatter(false) };
  const { selectedCompany } = useCompany();
  const columns = useMemo(() => batchColumns(costsHidden), [costsHidden]);
  const rules = useLoadedTableColumnMenus(
    isLoading ? [] : (data?.rawMaterial.batches ?? []),
    columns,
    JSON.stringify([
      selectedCompany?.id,
      selectedCompany?.role,
      data?.from,
      data?.to,
      data?.valuationMode,
      costsHidden,
    ]),
    "production-overview-batches"
  );
  const totals = batchTotals(rules.active, rules.filteredRows, data);
  return (
    <ExpandableCard
      title={t("factory-production.mixBatches")}
      badge={
        isLoading ? undefined : t("factory-production.mixBatchCount", { count: data?.rawMaterial.totalBatches ?? 0 })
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
        <p className="text-center text-muted-foreground py-6 text-sm">{t("factory-production.noMixBatchesIn")}</p>
      ) : (
        <div className="table-responsive">
          {rules.active && (
            <FilteredNote
              shown={rules.filteredRows.length}
              total={data.rawMaterial.batches.length}
              clear={rules.clear}
              testId="production-overview-batches-filtered"
            />
          )}
          <DataTable
            mobileLayout="scroll"
            columns={mixBatchColumns({
              t,
              menu: (field) => rules.render(field, "desktop"),
              costsHidden,
              money,
              totals,
            })}
            rows={rules.filteredRows}
            rowKey={(b) => b.id}
            onRowClick={(b) => setSelectedMixBatchId(b.id)}
            rowProps={(b) => ({
              "data-testid": `row-batch-${b.id}`,
              role: "button",
              "aria-label": t("factory-production.viewMixBatchDetails", { batchCode: String(b.batchCode) }),
            })}
            emptyMessage={t("factory-production.noBatchesMatchThe")}
            footerWhenEmpty
          />
        </div>
      )}
    </ExpandableCard>
  );
}

/** Weight and cost of the batches listed; the period's own totals while no filter is on. */
function batchTotals(filtered: boolean, rows: readonly MixRow[], data: SummaryState["data"]) {
  if (!filtered) return { weight: data?.rawMaterial.totalWeightKg ?? 0, cost: data?.rawMaterial.totalCost ?? 0 };
  return { weight: sumRows(rows, (row) => row.totalWeightKg), cost: sumRows(rows, (row) => row.totalCost) };
}

function mixBatchColumns({
  t,
  menu,
  costsHidden,
  money,
  totals,
}: {
  t: typeof factoryProductionText;
  menu: (field: "code" | "name" | "date" | "weight" | "rate" | "cost") => ReactNode;
  costsHidden: boolean;
  money: {
    total: ReturnType<typeof useCompactDisplayUsdFormatter>;
    rate: ReturnType<typeof useDisplayUsdNumberFormatter>;
  };
  totals: { weight: number; cost: number };
}): DataTableColumnInput<MixRow>[] {
  return [
    {
      id: "code",
      header: menu("code"),
      className: "font-mono text-sm text-primary hover:underline",
      cell: (b) => b.batchCode,
      footer: t("factory-production.totals"),
      footerClassName: "text-sm text-muted-foreground",
    },
    { id: "name", header: menu("name"), className: "text-sm text-muted-foreground", cell: (b) => b.name || "—" },
    {
      id: "date",
      header: menu("date"),
      className: "text-sm text-muted-foreground",
      cell: (b) => b.batchDate || b.createdAt?.slice(0, 10) || "—",
    },
    {
      id: "weight",
      header: menu("weight"),
      numeric: true,
      className: "font-mono text-sm",
      cell: (b) => formatKg(parseFloat(b.totalWeightKg)),
      footer: formatKg(totals.weight),
      footerClassName: "font-mono font-bold",
    },
    !costsHidden && {
      id: "rate",
      header: menu("rate"),
      numeric: true,
      className: "font-mono text-sm",
      cell: (b) => money.rate(Number(b.costPerKg || 0), 4),
    },
    !costsHidden && {
      id: "cost",
      header: menu("cost"),
      numeric: true,
      className: "font-mono font-semibold",
      cell: (b) => money.total(parseFloat(b.totalCost)),
      footer: money.total(totals.cost),
      footerClassName: "font-mono font-bold",
    },
  ];
}
