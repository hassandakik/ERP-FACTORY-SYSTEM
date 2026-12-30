import { formatKg } from "@/lib/format";
import { useMemo } from "react";
import { useCompany } from "@/contexts/CompanyContext";
import { defineLoadedTableColumns, useLoadedTableColumnMenus } from "@/hooks/useLoadedTableColumnMenus";
import { FilteredNote } from "@/pages/stock-ledger/columnFilterParts";
// Extracted from ./ProductionTabPanel.tsx to keep that module under the source-size cap.
import { SURFACE_CLASS } from "@/components/pageLook";
import { cn } from "@/lib/utils";
import { Skeleton } from "@/components/ui/skeleton";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { useCompactDisplayUsdFormatter, useDisplayUsdNumberFormatter } from "@/hooks/use-display-usd-formatter";
import { ExpandableCard } from "./ExpandableCard";
import { getProductionSummaryFormulas, ProductionSummaryFormulaScope } from "./ProductionSummaryMetric";
import { useProductionTabPanelState } from "./ProductionTabPanelSection";
import { type SummaryState, ProductionMoneySummary } from "./ProductionMoneySummary";
import { ProductionWeightSummary } from "./ProductionWeightSummary";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryProductionCatalog, factoryProductionText } from "@/i18n/catalog/factory-production";

export function ProductionTabPanelCardSummaryBar({
  data,
  isLoading,
  productionProfitMarginPct,
  productionProfitValue,
  showMoneySummary,
  valuationMode,
}: Pick<
  ReturnType<typeof useProductionTabPanelState>,
  "data" | "isLoading" | "productionProfitMarginPct" | "productionProfitValue" | "showMoneySummary" | "valuationMode"
>) {
  const { tNode } = useModuleTranslation(factoryProductionCatalog);
  const money = useCompactDisplayUsdFormatter();
  const formulas = getProductionSummaryFormulas(data, valuationMode, productionProfitValue, productionProfitMarginPct, {
    money,
    rate: (value) => money(value, 0, 10),
  });
  return (
    <ProductionSummaryFormulaScope>
      <section
        className={cn("grid", showMoneySummary && "lg:grid-cols-[minmax(0,1fr)_22rem]", SURFACE_CLASS)}
        data-testid="card-summary-bar"
      >
        {isLoading ? (
          <div className="space-y-4 p-5 sm:p-7">
            <Skeleton className="h-5 w-24" />
            <Skeleton className="h-11 w-48" />
            <Skeleton className="h-5 w-full max-w-md" />
          </div>
        ) : (
          <>
            {showMoneySummary && (
              <div className="min-w-0 p-5 sm:p-7">
                <ProductionMoneySummary
                  {...{ data, productionProfitMarginPct, productionProfitValue, valuationMode, formulas }}
                />
                {data && data.summary.missingSellingPriceBales > 0 && (
                  <p role="status" className="mt-4 text-sm font-medium text-warning-soft-foreground">
                    {tNode("factory-production.missingSellingPricesFor", {
                      count: Number(data.summary.missingSellingPriceBales),
                      missingSellingPriceBales: data.summary.missingSellingPriceBales,
                    })}
                  </p>
                )}
              </div>
            )}
            <div
              className={cn(
                "flex items-center p-5 sm:p-7",
                showMoneySummary && "border-t border-border/60 bg-muted/30 lg:border-s lg:border-t-0"
              )}
            >
              <ProductionWeightSummary data={data} formulas={formulas} />
            </div>
          </>
        )}
      </section>
    </ProductionSummaryFormulaScope>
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
  const fmtMoney = useCompactDisplayUsdFormatter();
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
  const renderProductionMixBatchRow = () => (
    <Table mobileLayout="scroll">
      <TableHeader>
        <TableRow>
          <TableHead>{rules.render("code", "desktop")}</TableHead>
          <TableHead>{rules.render("name", "desktop")}</TableHead>
          <TableHead>{rules.render("date", "desktop")}</TableHead>
          <TableHead className="text-end">{rules.render("weight", "desktop")}</TableHead>
          {!costsHidden && <TableHead className="text-end">{rules.render("rate", "desktop")}</TableHead>}
          {!costsHidden && <TableHead className="text-end">{rules.render("cost", "desktop")}</TableHead>}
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
            {t("factory-production.totals")}
          </td>
          <td className="px-4 py-2 text-end font-mono font-bold">
            {formatKg(
              rules.active
                ? rules.filteredRows.reduce((sum, row) => sum + Number(row.totalWeightKg), 0)
                : (data?.rawMaterial.totalWeightKg ?? 0)
            )}
          </td>
          {!costsHidden && <td />}
          {!costsHidden && (
            <td className="px-4 py-2 text-end font-mono font-bold">
              {fmtMoney(
                rules.active
                  ? rules.filteredRows.reduce((sum, row) => sum + Number(row.totalCost), 0)
                  : (data?.rawMaterial.totalCost ?? 0)
              )}
            </td>
          )}
        </tr>
      </tfoot>
    </Table>
  );
  return (
    <ExpandableCard
      title={t("factory-production.mixBatches")}
      badge={
        isLoading ? undefined : t("factory-production.mixBatchCount", { count: data?.rawMaterial.totalBatches ?? 0 })
      }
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
          {rules.active && !rules.filteredRows.length && (
            <p className="text-sm text-muted-foreground">{t("factory-production.noBatchesMatchThe")}</p>
          )}
          {renderProductionMixBatchRow()}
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
  const { t } = useModuleTranslation(factoryProductionCatalog);
  const fmtMoney = useCompactDisplayUsdFormatter();
  const fmtUnitRate = useDisplayUsdNumberFormatter(false);
  return (
    <TableRow
      data-testid={`row-batch-${b.id}`}
      className="cursor-pointer hover:bg-muted/50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary"
      role="button"
      tabIndex={0}
      aria-label={t("factory-production.viewMixBatchDetails", { batchCode: String(b.batchCode) })}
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
      <TableCell className="text-end font-mono text-sm">{formatKg(parseFloat(b.totalWeightKg))}</TableCell>
      {!costsHidden && (
        <TableCell className="text-end font-mono text-sm">{fmtUnitRate(Number(b.costPerKg || 0), 4)}</TableCell>
      )}
      {!costsHidden && (
        <TableCell className="text-end font-mono font-semibold">{fmtMoney(parseFloat(b.totalCost))}</TableCell>
      )}
    </TableRow>
  );
}
