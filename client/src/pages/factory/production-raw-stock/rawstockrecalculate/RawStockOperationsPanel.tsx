import { CheckCircle2, RefreshCw } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";

import { useRawStockOperationsPanelState, type RawStockOperationsPanelProps } from "./useRawStockOperationsPanelState";
import { RawStockOperationsPanelSection } from "./RawStockOperationsPanelSection";
import { RawStockSourceMismatchTable } from "./RawStockSourceMismatchTable";
import { RawStockFullAuditTab } from "./RawStockFullAuditTab";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryRawCatalog } from "@/i18n/catalog/factory-raw";

export function RawStockOperationsPanel(props: RawStockOperationsPanelProps) {
  const { t, tNode } = useModuleTranslation(factoryRawCatalog);
  const {
    activeTab,
    affectedBatches,
    allSelected,
    allSourceMismatchSelected,
    applyAllSafeMutation,
    applyMutation,
    auditLoading,
    autoApplyFxMutation,
    batchesLoading,
    expandedBatchSources,
    fixAllSourcesMutation,
    fixableSourceMismatches,
    fullAudit,
    fxUnresolvedRows,
    handleApply,
    handleApplyAllSafe,
    handleFixAllSources,
    handleFixPartialOffloads,
    handleFixSourceMismatches,
    hiddenHistoricalCount,
    includeCompletedBatches,
    isLoading,
    isPreviewError,
    manualRates,
    manualSourceMismatches,
    partialOffloadCandidates,
    previewErrorMsg,
    refetch,
    rows,
    selected,
    selectedIds,
    selectedZeroCostSources,
    setDetailBatchId,
    setManualRates,
    sourceMismatchFixMutation,
    sourceMismatchLoading,
    sourceMismatches,
    toggleAll,
    toggleAllSourceMismatches,
    toggleBatchSourcesExpanded,
    toggleOne,
    toggleSourceMismatch,
    unchangedCount,
    visibleChangedRows,
  } = useRawStockOperationsPanelState(props);

  return (
    <>
      {/* ── Tab: Container Cost Recalc ─────────────────────────────────────── */}
      {activeTab === "recalc" && (
        <RawStockOperationsPanelSection
          affectedBatches={affectedBatches}
          allSelected={allSelected}
          applyMutation={applyMutation}
          batchesLoading={batchesLoading}
          expandedBatchSources={expandedBatchSources}
          fxUnresolvedRows={fxUnresolvedRows}
          handleApply={handleApply}
          handleFixPartialOffloads={handleFixPartialOffloads}
          hiddenHistoricalCount={hiddenHistoricalCount}
          includeCompletedBatches={includeCompletedBatches}
          isLoading={isLoading}
          isPreviewError={isPreviewError}
          partialOffloadCandidates={partialOffloadCandidates}
          previewErrorMsg={previewErrorMsg}
          refetch={refetch}
          rows={rows}
          selected={selected}
          selectedIds={selectedIds}
          setDetailBatchId={setDetailBatchId}
          toggleAll={toggleAll}
          toggleBatchSourcesExpanded={toggleBatchSourcesExpanded}
          toggleOne={toggleOne}
          unchangedCount={unchangedCount}
          visibleChangedRows={visibleChangedRows}
        />
      )}

      {/* ── Tab: Source Cost Mismatches ────────────────────────────────────── */}
      {activeTab === "sources" && (
        <div className="space-y-3">
          <SourceMismatchIntro />
          {sourceMismatchLoading ? (
            <Skeleton className="h-24 w-full" />
          ) : (sourceMismatches || []).length === 0 ? (
            <div className="text-xs text-muted-foreground py-6 text-center border rounded-md bg-card">
              {t("factory-raw.noSourceCostMismatches")}
            </div>
          ) : (
            <>
              <RawStockSourceMismatchTable
                {...{ allSourceMismatchSelected, toggleAllSourceMismatches, fixableSourceMismatches, sourceMismatches }}
                {...{ selectedZeroCostSources, toggleSourceMismatch, setDetailBatchId, manualRates, setManualRates }}
              />
              <div className="flex items-center justify-between gap-2">
                <p className="text-xs text-muted-foreground">
                  {tNode("factory-raw.fixableAutomaticallyNeedA", {
                    count: fixableSourceMismatches.length,
                    count2: manualSourceMismatches.length,
                  })}
                </p>
                <div className="flex items-center gap-2">
                  {fixableSourceMismatches.length > 0 && (
                    <FixAllFixableMismatchesButton
                      sourceMismatchFixMutation={sourceMismatchFixMutation}
                      handleFixAllSources={handleFixAllSources}
                      fixableSourceMismatches={fixableSourceMismatches}
                    />
                  )}
                  <Button
                    size="sm"
                    disabled={
                      selectedZeroCostSources.size === 0 ||
                      sourceMismatchFixMutation.isPending ||
                      fixAllSourcesMutation.isPending
                    }
                    onClick={handleFixSourceMismatches}
                  >
                    <CheckCircle2 className="h-4 w-4 me-1.5" />
                    {tNode("factory-raw.fixSelected", { size: selectedZeroCostSources.size })}
                  </Button>
                </div>
              </div>
            </>
          )}
        </div>
      )}

      {/* ── Tab: Full Audit ────────────────────────────────────────────────── */}
      {activeTab === "audit" && (
        <RawStockFullAuditTab
          auditLoading={auditLoading}
          fullAudit={fullAudit}
          applyAllSafeMutation={applyAllSafeMutation}
          handleApplyAllSafe={handleApplyAllSafe}
          autoApplyFxMutation={autoApplyFxMutation}
        />
      )}
    </>
  );
}

function FixAllFixableMismatchesButton({
  sourceMismatchFixMutation,
  handleFixAllSources,
  fixableSourceMismatches,
}: {
  sourceMismatchFixMutation: ReturnType<typeof useRawStockOperationsPanelState>["sourceMismatchFixMutation"];
  handleFixAllSources: ReturnType<typeof useRawStockOperationsPanelState>["handleFixAllSources"];
  fixableSourceMismatches: ReturnType<typeof useRawStockOperationsPanelState>["fixableSourceMismatches"];
}) {
  const { t, tNode } = useModuleTranslation(factoryRawCatalog);
  return (
    <Button
      size="sm"
      variant="outline"
      disabled={sourceMismatchFixMutation.isPending}
      onClick={handleFixAllSources}
      title={t("factory-raw.fixAllFixableMismatches")}
    >
      <RefreshCw className="h-4 w-4 me-1.5" />
      {tNode("factory-raw.fixAll", { count: fixableSourceMismatches.length })}
    </Button>
  );
}

function SourceMismatchIntro() {
  const { t } = useModuleTranslation(factoryRawCatalog);
  return (
    <div>
      <h2 className="text-sm font-semibold leading-tight">{t("factory-raw.mixBatchSourceCost")}</h2>
      <p className="text-xs text-muted-foreground leading-tight">{t("factory-raw.sourcesWhoseRecordedCost")}</p>
    </div>
  );
}
