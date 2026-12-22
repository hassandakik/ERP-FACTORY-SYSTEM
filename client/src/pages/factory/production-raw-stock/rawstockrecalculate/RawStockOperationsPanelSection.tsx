// Extracted from ./RawStockOperationsPanel.tsx to keep that module under the source-size cap.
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
  const renderRawStockRecalcContainersHeader = () => visibleChangedRows.length === 0 && rows !== undefined ? (
            <div className="text-sm text-muted-foreground py-12 text-center border rounded-md bg-card">
              Nothing to fix — every container's cost/kg already matches its stored charges.
              {unchangedCount > 0 && ` (${unchangedCount} container(s) checked, all correct.)`}
            </div>
          ) : (
            <>
              <div className="text-xs text-muted-foreground">
                {visibleChangedRows.length} container(s) have a mismatch
                {unchangedCount > 0 ? ` — ${unchangedCount} other container(s) are already correct and hidden.` : "."}
              </div>
              <div className="border rounded-md overflow-hidden bg-card shadow-xs">
                <Table mobileLayout="cards">
                  <RawStockRecalcContainersHeader allSelected={allSelected} toggleAll={toggleAll} />
                  <TableBody>
                    {visibleChangedRows.map((row) => (
                      <TableRow key={row.containerId} className="group">
                        <TableCell>
                          <Checkbox
                            checked={selected.has(row.containerId)}
                            onCheckedChange={() => toggleOne(row.containerId)}
                            {...labelled(`Select ${row.containerNumber}`, `checkbox-row-${row.containerId}`)}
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
                            <span className="text-warning-soft-foreground">fully used</span>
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
          <div className="font-medium">Failed to load recalculation preview.</div>
          <div className="text-xs">
            {getRawStockErrorMessage(previewErrorMsg, "An unexpected error occurred. Check server logs.")}
          </div>
          <Button size="sm" variant="outline" onClick={voidAsync(() => refetch())}>
            Retry
          </Button>
        </div>
      ) : isLoading ? (
        <div className="text-sm text-muted-foreground py-12 text-center">Computing recalculation preview...</div>
      ) : (
        <>
          {fxUnresolvedRows.length > 0 && (
            <div className="border border-warning-soft-border bg-warning-soft rounded-md p-3 text-xs text-warning-soft-foreground space-y-1">
              <div className="font-medium">
                {fxUnresolvedRows.length} container(s) have an unresolved/unconfirmed exchange rate and were skipped.
              </div>
              <div className="flex flex-wrap gap-x-3 gap-y-0.5 font-mono">
                {fxUnresolvedRows.map((r) => (
                  <span key={r.containerId}>
                    {r.containerNumber} ({r.currencyCode})
                  </span>
                ))}
              </div>
              <div>Resolve/confirm these containers' exchange rates first, then refresh.</div>
            </div>
          )}

          {hiddenHistoricalCount > 0 && (
            <div className="text-xs text-muted-foreground bg-muted/40 border rounded-md px-3 py-2">
              {hiddenHistoricalCount} CLOSED/COMPLETED container(s) with mismatches are hidden — enable "Include
              CLOSED/COMPLETED containers" to see and repair them.
            </div>
          )}
          {renderRawStockRecalcContainersHeader()}
          {selectedIds.length > 0 && (
            <div className="space-y-2">
              <div className="flex items-center gap-2 text-xs text-muted-foreground">
                <Layers className="h-3.5 w-3.5" />
                Mix batches that would be affected by the selected container(s)
                {batchesLoading && " — loading..."}
              </div>
              {matchesBatchesLoadingAffectedBatches() ? (
                <div className="text-xs text-muted-foreground py-6 text-center border rounded-md bg-card">
                  No mix batches are sourced from the selected container(s)
                  {!includeCompletedBatches ? " (that are still open)." : "."}
                </div>
              ) : (
                <div className="border rounded-md overflow-hidden bg-card shadow-xs">
                  <Table mobileLayout="cards">
                    <RawStockRecalcBatchesHeader />
                    <TableBody>
                      {(affectedBatches || []).map((b) => (
                        <>
                          <TableRow
                            key={b.batchId}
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
                                  {formatNumber(sc.weightKg)} kg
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
                        </>
                      ))}
                    </TableBody>
                  </Table>
                </div>
              )}
              <div className="text-xs text-muted-foreground">
                Click a batch row to expand per-container sources · click the batch code to open its full detail.
              </div>
            </div>
          )}
        </>
      )}
    </>
  );
}
