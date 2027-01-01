// Extracted from ./RawStockOperationsPanel.tsx to keep that module under the source-size cap.
import { Layers } from "lucide-react";
import { Button } from "@/components/ui/button";
import { getRawStockErrorMessage } from "../useRawStockRecalculate";
import { useRawStockOperationsPanelState } from "./useRawStockOperationsPanelState";
import { RawStockRecalcActions } from "./RawStockRecalcActions";
import { RawStockRecalcContainersTable } from "./RawStockRecalcContainersTable";
import { RawStockRecalcBatchesTable } from "./RawStockRecalcBatchesTable";
import { voidAsync } from "@/lib/voidAsync";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryRawCatalog, factoryRawText } from "@/i18n/catalog/factory-raw";

export function RawStockOperationsPanelSection({
  affectedBatches,
  allSelected,
  applyMutation,
  batchesLoading,
  expandedBatchSources,
  fxUnresolvedRows,
  handleApply,
  handleFixPartialOffloads,
  hiddenHistoricalCount,
  includeCompletedBatches,
  isLoading,
  isPreviewError,
  partialOffloadCandidates,
  previewErrorMsg,
  refetch,
  rows,
  selected,
  selectedIds,
  setDetailBatchId,
  toggleAll,
  toggleBatchSourcesExpanded,
  toggleOne,
  unchangedCount,
  visibleChangedRows,
}: Pick<
  ReturnType<typeof useRawStockOperationsPanelState>,
  | "affectedBatches"
  | "allSelected"
  | "applyMutation"
  | "batchesLoading"
  | "expandedBatchSources"
  | "fxUnresolvedRows"
  | "handleApply"
  | "handleFixPartialOffloads"
  | "hiddenHistoricalCount"
  | "includeCompletedBatches"
  | "isLoading"
  | "isPreviewError"
  | "partialOffloadCandidates"
  | "previewErrorMsg"
  | "refetch"
  | "rows"
  | "selected"
  | "selectedIds"
  | "setDetailBatchId"
  | "toggleAll"
  | "toggleBatchSourcesExpanded"
  | "toggleOne"
  | "unchangedCount"
  | "visibleChangedRows"
>) {
  const { t, tNode } = useModuleTranslation(factoryRawCatalog);
  const renderRawStockRecalcContainersHeader = () =>
    visibleChangedRows.length === 0 && rows !== undefined ? (
      <div className="text-sm text-muted-foreground py-12 text-center border rounded-md bg-card">
        {tNode("factory-raw.nothingToFixEvery", {
          value:
            unchangedCount > 0 &&
            ` ${t("factory-raw.containerSCheckedAll", { unchangedCount: String(unchangedCount) })}`,
        })}
      </div>
    ) : (
      <>
        <div className="text-xs text-muted-foreground">
          {tNode("factory-raw.containerSHaveA", {
            count: visibleChangedRows.length,
            value:
              unchangedCount > 0
                ? ` ${t("factory-raw.otherContainerSAre", { unchangedCount: String(unchangedCount) })}`
                : ".",
          })}
        </div>
        <RawStockRecalcContainersTable {...{ allSelected, toggleAll, selected, toggleOne }} rows={visibleChangedRows} />
      </>
    );
  const matchesBatchesLoadingAffectedBatches = () => !batchesLoading && (affectedBatches || []).length === 0;
  return (
    <>
      <RawStockRecalcActions
        partialOffloadCandidates={partialOffloadCandidates}
        applyMutation={applyMutation}
        handleFixPartialOffloads={handleFixPartialOffloads}
        selected={selected}
        handleApply={handleApply}
      />

      {isPreviewError ? (
        <div className="border border-destructive-soft-border bg-destructive-soft rounded-md p-3 text-sm text-destructive-soft-foreground space-y-2">
          <div className="font-medium">{t("factory-raw.failedToLoadRecalculation")}</div>
          <div className="text-xs">
            {getRawStockErrorMessage(previewErrorMsg, factoryRawText("factory-raw.anUnexpectedErrorOccurredCheck"))}
          </div>
          <Button size="sm" variant="outline" onClick={voidAsync(() => refetch())}>
            {t("factory-raw.retry")}
          </Button>
        </div>
      ) : isLoading ? (
        <div className="text-sm text-muted-foreground py-12 text-center">
          {t("factory-raw.computingRecalculationPreview")}
        </div>
      ) : (
        <>
          {fxUnresolvedRows.length > 0 && (
            <div className="border border-warning-soft-border bg-warning-soft rounded-md p-3 text-xs text-warning-soft-foreground space-y-1">
              <div className="font-medium">
                {tNode("factory-raw.containerSHaveAn", { count: fxUnresolvedRows.length })}
              </div>
              <div className="flex flex-wrap gap-x-3 gap-y-0.5 font-mono">
                {fxUnresolvedRows.map((r) => (
                  <span key={r.containerId}>
                    {r.containerNumber} ({r.currencyCode})
                  </span>
                ))}
              </div>
              <div>{t("factory-raw.resolveConfirmTheseContainers")}</div>
            </div>
          )}

          {hiddenHistoricalCount > 0 && (
            <div className="text-xs text-muted-foreground bg-muted/40 border rounded-md px-3 py-2">
              {tNode("factory-raw.closedCompletedContainerS", { hiddenHistoricalCount })}
            </div>
          )}
          {renderRawStockRecalcContainersHeader()}
          {selectedIds.length > 0 && (
            <div className="space-y-2">
              <div className="flex items-center gap-2 text-xs text-muted-foreground">
                <Layers className="h-3.5 w-3.5" />
                {tNode("factory-raw.mixBatchesThatWould", {
                  batchesLoading: batchesLoading && ` ${t("factory-raw.loading")}`,
                })}
              </div>
              {matchesBatchesLoadingAffectedBatches() ? (
                <div className="text-xs text-muted-foreground py-6 text-center border rounded-md bg-card">
                  {tNode("factory-raw.noMixBatchesAre", {
                    value: !includeCompletedBatches ? ` ${t("factory-raw.thatAreStillOpen")}` : ".",
                  })}
                </div>
              ) : (
                <RawStockRecalcBatchesTable
                  {...{ expandedBatchSources, toggleBatchSourcesExpanded, setDetailBatchId }}
                  batches={affectedBatches || []}
                />
              )}
              <div className="text-xs text-muted-foreground">{t("factory-raw.clickABatchRow")}</div>
            </div>
          )}
        </>
      )}
    </>
  );
}
