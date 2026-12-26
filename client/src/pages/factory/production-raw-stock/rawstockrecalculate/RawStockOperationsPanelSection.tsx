import type { RecalcRow } from "@/pages/factory/production-raw-stock/rawstockrecalculate/types";
// Extracted from ./RawStockOperationsPanel.tsx to keep that module under the source-size cap.
import { Fragment } from "react";
import { ChevronDown, ChevronRight, Layers } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Table, TableBody, TableCell, TableRow } from "@/components/ui/table";
import { formatNumber } from "@/lib/formatNumber";
import { labelled } from "../../shared/factoryA11yProps";
import { badgePct, statusBadge } from "./presentation";
import { getRawStockErrorMessage } from "../useRawStockRecalculate";
import { useRawStockOperationsPanelState } from "./useRawStockOperationsPanelState";
import { RawStockRecalcActions } from "./RawStockRecalcActions";
import { RawStockRecalcContainersHeader } from "./RawStockRecalcContainersHeader";
import { RawStockRecalcBatchesHeader } from "./RawStockRecalcBatchesHeader";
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
        <div className="border rounded-md overflow-hidden bg-card shadow-xs">
          <Table mobileLayout="cards">
            <RawStockRecalcContainersHeader allSelected={allSelected} toggleAll={toggleAll} />
            <SelectSection visibleChangedRows={visibleChangedRows} selected={selected} toggleOne={toggleOne} />
          </Table>
        </div>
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
                <div className="border rounded-md overflow-hidden bg-card shadow-xs">
                  <Table mobileLayout="cards">
                    <RawStockRecalcBatchesHeader />
                    <TableBody>
                      {(affectedBatches || []).map((b) => (
                        <Fragment key={b.batchId}>
                          <TableRow
                            className="cursor-pointer hover:bg-muted/40"
                            onClick={() => toggleBatchSourcesExpanded(b.batchId)}
                            data-testid={`row-affected-batch-${b.batchId}`}
                          >
                            <TableCell className="text-muted-foreground">
                              {expandedBatchSources.has(b.batchId) ? (
                                <ChevronDown className="h-3.5 w-3.5" />
                              ) : (
                                <ChevronRight className="h-3.5 w-3.5 rtl:-scale-x-100" />
                              )}
                            </TableCell>
                            <TableCell
                              className="font-mono text-xs"
                              onClick={(e) => {
                                e.stopPropagation();
                                setDetailBatchId(b.batchId);
                              }}
                            >
                              <span className="hover:underline cursor-pointer">{b.batchCode}</span>
                              {b.name ? <span className="text-muted-foreground"> — {b.name}</span> : null}
                            </TableCell>
                            <TableCell className="text-xs text-muted-foreground">
                              {b.batchDate ? new Date(b.batchDate).toLocaleDateString() : "—"}
                            </TableCell>
                            <TableCell>
                              <Badge
                                variant="outline"
                                className={
                                  b.wasCompleted
                                    ? "text-warning-soft-foreground border-warning-soft-border bg-warning-soft"
                                    : "text-muted-foreground"
                                }
                              >
                                {b.status}
                              </Badge>
                            </TableCell>
                            <TableCell className="text-end font-mono text-xs text-muted-foreground">
                              {formatNumber(b.totalWeightKg)}
                            </TableCell>
                            <TableCell className="text-end font-mono text-xs text-muted-foreground">
                              {formatNumber(b.weightKgFromSelectedContainers)}
                            </TableCell>
                            <TableCell className="text-end font-mono text-xs text-muted-foreground">
                              ${(b.oldCostPerKg ?? 0).toFixed(6)}
                            </TableCell>
                            <TableCell className="text-end font-mono text-xs font-medium">
                              ${(b.newCostPerKg ?? 0).toFixed(6)}
                            </TableCell>
                            <TableCell className="text-end font-mono text-xs">
                              {(b.costDifferencePerKg ?? 0) > 0 ? "+" : ""}${(b.costDifferencePerKg ?? 0).toFixed(6)}
                            </TableCell>
                            <TableCell className="text-end font-mono text-xs">
                              {(b.totalCostDifference ?? 0) > 0 ? "+" : ""}${(b.totalCostDifference ?? 0).toFixed(2)}
                            </TableCell>
                            <TableCell className="text-end">{badgePct(b.diffPct)}</TableCell>
                            <TableCell className="text-end font-mono text-xs text-muted-foreground">
                              {b.baleCount}
                            </TableCell>
                          </TableRow>
                          {expandedBatchSources.has(b.batchId) &&
                            (b.sourceChanges || []).map((sc) => (
                              <TableRow key={`${b.batchId}-${sc.containerId}`} className="bg-muted/20">
                                <TableCell />
                                <TableCell colSpan={2} className="font-mono text-[11px] text-muted-foreground ps-8">
                                  ↳ {sc.containerNumber}
                                </TableCell>
                                <TableCell />
                                <TableCell />
                                <TableCell className="text-end font-mono text-[11px] text-muted-foreground">
                                  {tNode("factory-raw.kg19", { weightKg: formatNumber(sc.weightKg) })}
                                </TableCell>
                                <TableCell className="text-end font-mono text-[11px] text-muted-foreground">
                                  ${(sc.oldCostPerKgUsd ?? 0).toFixed(6)}
                                </TableCell>
                                <TableCell className="text-end font-mono text-[11px]">
                                  ${(sc.newCostPerKgUsd ?? 0).toFixed(6)}
                                </TableCell>
                                <TableCell colSpan={4} />
                              </TableRow>
                            ))}
                        </Fragment>
                      ))}
                    </TableBody>
                  </Table>
                </div>
              )}
              <div className="text-xs text-muted-foreground">{t("factory-raw.clickABatchRow")}</div>
            </div>
          )}
        </>
      )}
    </>
  );
}

function SelectSection({
  visibleChangedRows,
  selected,
  toggleOne,
}: {
  visibleChangedRows: RecalcRow[];
  selected: Set<number>;
  toggleOne: (containerId: number) => void;
}) {
  const { t } = useModuleTranslation(factoryRawCatalog);
  return (
    <TableBody>
      {visibleChangedRows.map((row) => (
        <TableRow key={row.containerId} className="group">
          <TableCell>
            <Checkbox
              checked={selected.has(row.containerId)}
              onCheckedChange={() => toggleOne(row.containerId)}
              {...labelled(
                t("factory-raw.select4", { containerNumber: String(row.containerNumber) }),
                `checkbox-row-${row.containerId}`
              )}
            />
          </TableCell>
          <TableCell className="font-mono text-xs">{row.containerNumber}</TableCell>
          <TableCell>{statusBadge(row.containerStatus)}</TableCell>
          <TableCell className="text-sm">{row.supplierName}</TableCell>
          <TableCell className="text-end font-mono text-xs text-muted-foreground">
            {formatNumber(row.receivedKg)}
          </TableCell>
          <TableCell className="text-end font-mono text-xs text-muted-foreground">
            {row.fullyUsed ? (
              <span className="text-warning-soft-foreground">{t("factory-raw.fullyUsed")}</span>
            ) : (
              formatNumber(row.remainingKg)
            )}
          </TableCell>
          <TableCell className="text-end font-mono text-xs text-muted-foreground">
            ${(row.old?.costPerKgUsd ?? 0).toFixed(6)}
          </TableCell>
          <TableCell className="text-end font-mono text-xs font-medium text-foreground">
            ${(row.next?.costPerKgUsd ?? 0).toFixed(6)}
          </TableCell>
          <TableCell className="text-end">{badgePct(row.diffPct)}</TableCell>
        </TableRow>
      ))}
    </TableBody>
  );
}
