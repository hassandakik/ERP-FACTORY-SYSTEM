import { CheckCircle2, RefreshCw } from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Skeleton } from "@/components/ui/skeleton";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { formatNumber } from "@/lib/formatNumber";

import { useRawStockOperationsPanelState, type RawStockOperationsPanelProps } from "./useRawStockOperationsPanelState";
import { RawStockOperationsPanelSection } from "./RawStockOperationsPanelSection";
import { RawStockFullAuditTab } from "./RawStockFullAuditTab";
import type { SourceMismatchRow } from "./types";

/** Checkbox props that carry each control's accessible name with its disabled state. */
const selectAllSources = (disabled: boolean) => ({ disabled, "aria-label": "Select all" });
const sourceCheckbox = (r: SourceMismatchRow) => ({
  disabled: !r.fixable && r.containerId != null,
  "aria-label": `Select ${r.batchCode}`,
});

export function RawStockOperationsPanel(props: RawStockOperationsPanelProps) {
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
          <div>
            <h2 className="text-sm font-semibold leading-tight">Mix-batch source cost mismatches</h2>
            <p className="text-xs text-muted-foreground leading-tight">
              Sources whose recorded cost/kg doesn't match the container's corrected USD cost — includes both zero-cost
              and nonzero-but-wrong values.
            </p>
          </div>
          {sourceMismatchLoading ? (
            <Skeleton className="h-24 w-full" />
          ) : (sourceMismatches || []).length === 0 ? (
            <div className="text-xs text-muted-foreground py-6 text-center border rounded-md bg-card">
              No source cost mismatches found.
            </div>
          ) : (
            <>
              <div className="border rounded-md overflow-hidden bg-card shadow-xs">
                <Table mobileLayout="cards">
                  <TableHeader className="bg-muted">
                    <TableRow>
                      <TableHead className="w-10">
                        <Checkbox
                          checked={allSourceMismatchSelected}
                          onCheckedChange={toggleAllSourceMismatches}
                          {...selectAllSources(fixableSourceMismatches.length === 0)}
                        />
                      </TableHead>
                      <TableHead>Batch</TableHead>
                      <TableHead>Source</TableHead>
                      <TableHead className="text-right">Weight (kg)</TableHead>
                      <TableHead className="text-right">Current $/kg (USD)</TableHead>
                      <TableHead className="text-right">Corrected $/kg (USD)</TableHead>
                      <TableHead>Status</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {(sourceMismatches || []).map((r) => (
                      <TableRow key={r.sourceId}>
                        <TableCell>
                          <Checkbox
                            checked={selectedZeroCostSources.has(r.sourceId)}
                            onCheckedChange={() => toggleSourceMismatch(r.sourceId)}
                            {...sourceCheckbox(r)}
                          />
                        </TableCell>
                        <TableCell
                          className="font-mono text-xs cursor-pointer hover:underline"
                          onClick={() => setDetailBatchId(r.batchId)}
                        >
                          {r.batchCode}
                        </TableCell>
                        <TableCell className="text-xs text-muted-foreground">
                          {r.containerNumber
                            ? `Container ${r.containerNumber}`
                            : r.supplierName
                              ? `Supplier: ${r.supplierName}`
                              : "—"}
                        </TableCell>
                        <TableCell className="text-right font-mono text-xs text-muted-foreground">
                          {formatNumber(r.weightKg)}
                        </TableCell>
                        <TableCell className="text-right font-mono text-xs text-muted-foreground">
                          ${(r.oldCostPerKgUsd ?? 0).toFixed(6)}
                        </TableCell>
                        <TableCell className="text-right font-mono text-xs font-medium">
                          {r.fixable ? (
                            `${(r.newCostPerKgUsd ?? 0).toFixed(6)}`
                          ) : r.containerId == null ? (
                            <input
                              type="number"
                              step="0.000001"
                              placeholder="Enter $/kg USD"
                              className="w-28 text-right text-xs border rounded-sm px-1.5 py-0.5 bg-background"
                              value={manualRates[r.sourceId] || ""}
                              onChange={(e) => setManualRates((prev) => ({ ...prev, [r.sourceId]: e.target.value }))}
                            />
                          ) : (
                            "—"
                          )}
                        </TableCell>
                        <TableCell className="text-xs" title={r.reason}>
                          {r.fixable ? (
                            <Badge
                              variant="outline"
                              className="text-success-soft-foreground border-success-soft-border bg-success-soft"
                            >
                              Ready
                            </Badge>
                          ) : r.containerId == null ? (
                            <Badge variant="outline" className="text-warning-soft-foreground border-warning-soft-border bg-warning-soft">
                              Needs manual rate
                            </Badge>
                          ) : (
                            <Badge variant="outline" className="text-muted-foreground">
                              Unresolved
                            </Badge>
                          )}
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>
              <div className="flex items-center justify-between gap-2">
                <p className="text-xs text-muted-foreground">
                  {fixableSourceMismatches.length} fixable automatically · {manualSourceMismatches.length} need a manual
                  rate.
                </p>
                <div className="flex items-center gap-2">
                  {fixableSourceMismatches.length > 0 && (
                    <Button
                      size="sm"
                      variant="outline"
                      disabled={sourceMismatchFixMutation.isPending}
                      onClick={handleFixAllSources}
                      title="Fix all fixable mismatches in one shot — no dry-run, admin-confirmed"
                    >
                      <RefreshCw className="h-4 w-4 mr-1.5" />
                      Fix All ({fixableSourceMismatches.length})
                    </Button>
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
                    <CheckCircle2 className="h-4 w-4 mr-1.5" />
                    Fix Selected ({selectedZeroCostSources.size})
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
