import type { ReactNode } from "react";
import { ProductionTargetRowFilters } from "./ProductionTargetRowFilters";
import { CalendarDays } from "lucide-react";
import { ProductionTargetDefaultsDialog } from "../productiontargets/ProductionTargetDefaultsDialog";
import { ProductionTargetsEditorDialog } from "../productiontargets/ProductionTargetsEditorDialog";
import { ProductionExcelRangeDialog } from "../productiontargets/ProductionExcelRangeDialog";
import { ProductionTargetsDateRangeDialog } from "../productiontargets/ProductionTargetsDateRangeDialog";
import { ProductionTargetKpiGrid } from "../productiontargets/ProductionTargetKpiGrid";
import { ProductionBonusesLauncher } from "../productiontargets/ProductionBonusesLauncher";
import { ProductionTargetNotices } from "../productiontargets/ProductionTargetNotices";
import { useFactoryProductionTargetsState } from "./useFactoryProductionTargetsState";
import { FactoryProductionTargetsSection } from "./FactoryProductionTargetsSection";
import { FactoryProductionTargetsReportCapture } from "./FactoryProductionTargetsReportCapture";
import { FactoryProductionTargetsContent } from "./FactoryProductionTargetsContent";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryProductionCatalog } from "@/i18n/catalog/factory-production";

export default function FactoryProductionTargets() {
  const { t } = useModuleTranslation(factoryProductionCatalog);
  const state = useFactoryProductionTargetsState();
  const {
    busy,
    canManageBonuses,
    collapsedGroups,
    customRange,
    dateRangeOpen,
    defaultsEditorOpen,
    editorOpen,
    endProductionMutation,
    excelRangeOpen,
    exportWeeklyMutation,
    finalized,
    groupedVisibleRows,
    isLoading,
    missingTargetDays,
    navigate,
    period,
    periodType,
    productionReportGroups,
    productionReportRef,
    referenceDate,
    rows,
    sendWhatsappMutation,
    setCollapsedGroups,
    setCustomRange,
    setDateRangeOpen,
    setDefaultsEditorOpen,
    setEditorOpen,
    setExcelRangeOpen,
    setPeriodType,
    setReferenceDate,
    totals,
    tr,
    workerTotals,
  } = state;

  return (
    <div className="min-w-0 space-y-4">
      <FactoryProductionTargetsContent
        busy={busy}
        customRange={customRange}
        endProductionMutation={endProductionMutation}
        exportWeeklyMutation={exportWeeklyMutation}
        finalized={finalized}
        period={period}
        periodType={periodType}
        referenceDate={referenceDate}
        rows={rows}
        sendWhatsappMutation={sendWhatsappMutation}
        setCustomRange={setCustomRange}
        setDateRangeOpen={setDateRangeOpen}
        setDefaultsEditorOpen={setDefaultsEditorOpen}
        setEditorOpen={setEditorOpen}
        setExcelRangeOpen={setExcelRangeOpen}
        setPeriodType={setPeriodType}
        setReferenceDate={setReferenceDate}
        tr={tr}
      />

      <TargetsPeriodNote period={period}>
        {periodType === "daily" ? tr("useEditorToManageTargets") : t("factory-production.targetsAndAttendanceAre")}
      </TargetsPeriodNote>

      <ProductionTargetNotices
        tr={tr}
        showMissingTargets={periodType !== "daily" && missingTargetDays > 0 && !isLoading}
        missingTargetDays={missingTargetDays}
        finalized={Boolean(finalized)}
      />

      <ProductionTargetKpiGrid
        tr={tr}
        totals={totals}
        workerTotals={workerTotals}
        missingTargetDays={missingTargetDays}
      />

      {periodType === "daily" && canManageBonuses && (
        <ProductionBonusesLauncher onOpen={() => navigate("/factory/production-bonuses?date=" + referenceDate)} />
      )}

      <ProductionTargetRowFilters state={state} />

      <FactoryProductionTargetsSection
        finalized={finalized}
        referenceDate={referenceDate}
        rows={rows}
        collapsedGroups={collapsedGroups}
        groupedVisibleRows={groupedVisibleRows}
        isLoading={isLoading}
        period={period}
        periodType={periodType}
        setCollapsedGroups={setCollapsedGroups}
        tr={tr}
      />

      {periodType !== "daily" && (
        <ProductionTargetsDateRangeDialog
          open={dateRangeOpen}
          onOpenChange={setDateRangeOpen}
          range={period}
          onApply={(nextRange) => {
            setCustomRange(nextRange);
            setDateRangeOpen(false);
          }}
        />
      )}

      <ProductionExcelRangeDialog
        open={excelRangeOpen}
        onOpenChange={setExcelRangeOpen}
        exporting={exportWeeklyMutation.isPending}
        onExport={(dates) => exportWeeklyMutation.mutate(dates)}
      />

      <ProductionTargetDefaultsDialog
        open={defaultsEditorOpen}
        onOpenChange={setDefaultsEditorOpen}
        rows={rows}
        effectiveFrom={referenceDate}
      />

      <ProductionTargetsEditorDialog
        open={editorOpen}
        onOpenChange={setEditorOpen}
        rows={rows}
        periodType={periodType}
        periodStart={period.start}
        periodEnd={period.end}
        finalized={finalized}
      />

      <FactoryProductionTargetsReportCapture
        productionReportGroups={productionReportGroups}
        productionReportRef={productionReportRef}
        referenceDate={referenceDate}
        rows={rows}
        totals={totals}
        tr={tr}
      />
    </div>
  );
}

/** The dates on screen and how targets work in this view. */
function TargetsPeriodNote({ period, children }: { period: { start: string; end: string }; children: ReactNode }) {
  return (
    <div className="flex w-fit max-w-full flex-wrap items-center gap-x-2 gap-y-1 rounded-lg border bg-muted/40 px-3 py-2 text-xs text-muted-foreground">
      <CalendarDays className="h-3.5 w-3.5 shrink-0" />
      <span className="font-medium tabular-nums text-foreground">
        {period.start}
        {period.end !== period.start ? ` — ${period.end}` : ""}
      </span>
      <span>{children}</span>
    </div>
  );
}
