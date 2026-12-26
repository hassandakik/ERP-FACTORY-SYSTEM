import type { ReportData } from "@/pages/factory/dailyproductionreport/types";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import { ChevronDown } from "lucide-react";
import "./production-overview-premium-skin.css";
import "./production-overview-premium-kpis.css";
import { EditMixBatchDialog } from "@/components/EditMixBatchDialog";
import { Skeleton } from "@/components/ui/skeleton";
import { TabsContent } from "@/components/ui/tabs";
import { Tag } from "lucide-react";
import { GRADE_COLORS, GRADE_ORDER, classifyByGrade } from "../utils";
import { ExpandableCard } from "./ExpandableCard";
import { CategoryProductBreakdown } from "./CategoryProductBreakdown";
import { CategoryPieChart } from "./CategoryPieChart";
import { MiniPieChart } from "./MiniPieChart";
import { ProductionGradeCumulativeValue } from "./ProductionGradeCumulativeValue";
import type { DailyProductionReportState } from "../useDailyProductionReport";
import { SalaryOverviewSection } from "./SalaryOverviewSection";
import { ProductionTabPanelSection, useProductionTabPanelState } from "./ProductionTabPanelSection";
import {
  ProductionTabPanelCardSummaryBar,
  ProductionTabPanelExpandableCardSection,
} from "./ProductionTabPanelCardSummaryBar";
import { ProductionControls } from "./ProductionControls";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryProductionCatalog } from "@/i18n/catalog/factory-production";

// Same grade grouping, but Wipers & Garbage is dropped so the remaining grades
// add up to 100% of saleable production.
const classifyByGradeExclWipers = (name: string): string => {
  const group = classifyByGrade(name);
  return group === "Wipers & Garbage" ? "__skip__" : group;
};

export function ProductionTabPanel(props: { report: DailyProductionReportState }) {
  const { t } = useModuleTranslation(factoryProductionCatalog);
  const panelState = useProductionTabPanelState(props);
  const {
    costsHidden,
    data,
    isLoading,
    isOwner,
    productionProfitMarginPct,
    productionProfitValue,
    report,
    selectedMixBatch,
    selectedMixBatchError,
    selectedMixBatchId,
    setSelectedMixBatchId,
    showMoneySummary,
    valuationMode,
  } = panelState;
  return (
    <>
      {/* ── Production tab ── */}
      <TabsContent
        value="production"
        className="factory-production-premium flex-1 overflow-y-auto p-4 gap-3 flex flex-col mt-0 data-[state=inactive]:hidden"
      >
        {/* Presentation-only controls: existing date and valuation handlers are unchanged. */}
        <ProductionControls state={panelState} />

        {/* Production charts — derived from exactly the same report data as before. */}
        {!isLoading &&
          data &&
          (() => {
            // For the Grade chart, use production.byCategory rows + ONE synthetic
            // "__WIPERS_GARBAGE__" row whose weight equals wipersGarbage.totalWeightKg.
            // This guarantees both charts show the identical Wipers & Garbage total,
            // regardless of the actual category names inside wipersGarbage.rows.
            const gradeRows: { categoryName: string; totalWeightKg: number }[] = [
              ...data.production.byCategory.map((c) => ({
                categoryName: c.categoryName,
                totalWeightKg: c.totalWeightKg,
              })),
              ...(data.wipersGarbage.totalWeightKg > 0
                ? [{ categoryName: "__WIPERS_GARBAGE__", totalWeightKg: data.wipersGarbage.totalWeightKg }]
                : []),
            ];
            const hasData = gradeRows.some((r) => r.totalWeightKg > 0);
            if (!hasData) return null;
            return (
              <div className="production-premium-chart-grid">
                <CategoryPieChart
                  byCategory={data.production.byCategory}
                  wipersGarbageKg={data.wipersGarbage.totalWeightKg}
                />
                <ProductionByGradeSection gradeRows={gradeRows} />
                <ProductionByGradeExclSection
                  gradeRows={gradeRows}
                  costsHidden={costsHidden}
                  isOwner={isOwner}
                  data={data}
                />
              </div>
            );
          })()}

        {/* ── Top Summary Bar ── */}
        <ProductionTabPanelCardSummaryBar
          data={data}
          isLoading={isLoading}
          isOwner={isOwner}
          productionProfitMarginPct={productionProfitMarginPct}
          productionProfitValue={productionProfitValue}
          showMoneySummary={showMoneySummary}
          valuationMode={valuationMode}
        />

        <SalaryOverviewSection report={report} />

        {/* Four matching KPI cards. The fourth contains both table balances. */}
        <Collapsible defaultOpen className="space-y-2">
          <CollapsibleTrigger className="flex w-full items-center gap-2 text-xs font-semibold uppercase tracking-widest text-muted-foreground [&[data-state=closed]>svg]:-rotate-90">
            <ChevronDown size={16} /> {t("factory-production.productionKpis")}
          </CollapsibleTrigger>
          <CollapsibleContent>
            <ProductionTabPanelSection
              costsHidden={costsHidden}
              data={data}
              isLoading={isLoading}
              isOwner={isOwner}
              valuationMode={valuationMode}
            />
          </CollapsibleContent>
        </Collapsible>

        {/* ── Expandable detail rows ── */}

        {/* Production by Category (each category expands to show its products) */}
        {(() => {
          // One expandable category, matching Location Inventory. The API supplies
          // real wiper/garbage products rather than synthetic category-name rows.
          const wgCats =
            data && data.wipersGarbage.rows.length > 0
              ? [
                  {
                    categoryName: "Wipers & Garbage",
                    qty: data.wipersGarbage.totalWipersQty + data.wipersGarbage.totalGarbageQty,
                    totalWeightKg: data.wipersGarbage.totalWeightKg,
                    totalValue: data.wipersGarbage.totalValue,
                  },
                ]
              : [];
          const wgProds = (data?.wipersGarbage.products ?? []).map((product) => ({
            ...product,
            categoryName: "Wipers & Garbage",
          }));
          const mergedCategories = [...(data?.production.byCategory ?? []), ...wgCats];
          const mergedProducts = [...(data?.production.byProduct ?? []), ...wgProds];
          const mergedTotalBales = (data?.production.totalBales ?? 0) + wgCats.reduce((s, c) => s + c.qty, 0);
          const mergedTotalWeightKg =
            (data?.production.totalWeightKg ?? 0) + wgCats.reduce((s, c) => s + c.totalWeightKg, 0);
          const mergedTotalValue = (data?.production.totalValue ?? 0) + wgCats.reduce((s, c) => s + c.totalValue, 0);
          return (
            <ExpandableCard
              title={t("factory-production.productionByCategory")}
              badge={
                isLoading
                  ? undefined
                  : t("factory-production.categoriesProducts", {
                      count: String(mergedCategories.length),
                      count2: String(mergedProducts.length),
                    })
              }
              icon={Tag}
              testId="card-category-breakdown"
            >
              {isLoading ? (
                <div className="space-y-2">
                  {[...Array(4)].map((_, i) => (
                    <Skeleton key={i} className="h-10 w-full" />
                  ))}
                </div>
              ) : !data || mergedCategories.length === 0 ? (
                <p className="text-center text-muted-foreground py-6 text-sm">
                  {t("factory-production.noBalesProducedIn")}
                </p>
              ) : (
                <CategoryProductBreakdown
                  categories={mergedCategories}
                  products={mergedProducts}
                  totalBales={mergedTotalBales}
                  totalWeightKg={mergedTotalWeightKg}
                  totalValue={mergedTotalValue}
                  periodScope={JSON.stringify([data.from, data.to])}
                  hideCosts={costsHidden}
                  valuationMode={valuationMode}
                />
              )}
            </ExpandableCard>
          );
        })()}

        {/* Mix Batches */}
        <ProductionTabPanelExpandableCardSection
          costsHidden={costsHidden}
          data={data}
          isLoading={isLoading}
          setSelectedMixBatchId={setSelectedMixBatchId}
        />
      </TabsContent>
      <EditMixBatchDialog
        batch={selectedMixBatch ?? null}
        open={selectedMixBatchId !== null}
        onOpenChange={(open) => {
          if (!open) setSelectedMixBatchId(null);
        }}
        readOnly
        hideCosts={costsHidden || isOwner}
        errorMessage={selectedMixBatchError ? t("factory-production.unableToLoadThis") : null}
      />
    </>
  );
}

function ProductionByGradeExclSection({
  gradeRows,
  costsHidden,
  isOwner,
  data,
}: {
  gradeRows: { categoryName: string; totalWeightKg: number }[];
  costsHidden: boolean;
  isOwner: boolean;
  data: ReportData;
}) {
  const { t } = useModuleTranslation(factoryProductionCatalog);
  return (
    <MiniPieChart
      title={t("factory-production.productionByGradeExcl")}
      allRows={gradeRows}
      classifyFn={classifyByGradeExclWipers}
      order={GRADE_ORDER}
      colors={GRADE_COLORS}
      testId="card-grade-pie-no-wipers"
      belowPie={!costsHidden && !isOwner ? <ProductionGradeCumulativeValue data={data} /> : undefined}
    />
  );
}

function ProductionByGradeSection({ gradeRows }: { gradeRows: { categoryName: string; totalWeightKg: number }[] }) {
  const { t } = useModuleTranslation(factoryProductionCatalog);
  return (
    <MiniPieChart
      title={t("factory-production.productionByGrade")}
      allRows={gradeRows}
      classifyFn={classifyByGrade}
      order={GRADE_ORDER}
      colors={GRADE_COLORS}
      testId="card-grade-pie"
    />
  );
}
