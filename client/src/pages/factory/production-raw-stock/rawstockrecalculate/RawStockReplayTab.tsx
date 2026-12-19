// Extracted from ./RawStockReplayPanel.tsx
import { RefreshCw } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { getRawStockErrorMessage } from "../useRawStockRecalculate";
import type { RawStockReplayPanelModel } from "./RawStockReplayPanelModel";
import { RawStockReplaySelectionControls } from "./RawStockReplaySelectionControls";
import { RawStockReplayPrepareControls } from "./RawStockReplayPrepareControls";
import { voidAsync } from "@/lib/voidAsync";

export function RawStockReplayTab({ m }: { m: RawStockReplayPanelModel }) {
  const { replayPreview } = m;
  const { selectedSupplierIds } = m;
  const resolveReplayPreviewSummarySafe = (activeReplayPreview: NonNullable<typeof replayPreview>) => activeReplayPreview.summary.safeSuppliers === 0 &&
                !activeReplayPreview.supplierRows.some(
                  (s) => !s.safeToRepair && s.reasons.length === 1 && s.reasons[0] === "TIMELINE_QUANTITY_MISMATCH"
                ) &&
                activeReplayPreview.supplierRows.length > 0 && (
                  <div className="text-sm text-muted-foreground py-8 text-center border rounded-md bg-card">
                    No suppliers are safe to repair automatically.
                    {activeReplayPreview.summary.manualReviewSuppliers > 0 &&
                      ` ${activeReplayPreview.summary.manualReviewSuppliers} supplier(s) require manual review (missing event dates or quantity mismatches).`}
                  </div>
                );
  return (
    <>
      {m.activeTab === "replay" && (
        <div className="space-y-4">
          <div className="flex items-center justify-between gap-2 flex-wrap">
            <div className="text-xs text-muted-foreground max-w-2xl">
              Replays container receipts, adjustments, and mix-batch consumption events in strict chronological order to
              compute the correct supplier moving-average rate at every point in time, then compares stored source costs
              against those historically-correct rates.
            </div>
            <Button
              size="sm"
              variant="outline"
              disabled={m.replayLoading}
              onClick={voidAsync(() => m.refetchReplay())}
              className="gap-2"
            >
              <RefreshCw className="h-3.5 w-3.5" />
              Refresh
            </Button>
          </div>

          {m.isReplayError && (
            <div className="border border-destructive-soft-border bg-destructive-soft rounded-md p-3 text-sm text-destructive-soft-foreground space-y-2">
              <div className="font-medium">Failed to load historical replay preview.</div>
              <div className="text-xs">
                {getRawStockErrorMessage(m.replayErrorMsg, "An unexpected error occurred. Check server logs.")}
              </div>
              <Button size="sm" variant="outline" onClick={voidAsync(() => m.refetchReplay())}>
                Retry
              </Button>
            </div>
          )}

          {m.replayLoading && (
            <div className="text-sm text-muted-foreground py-12 text-center">
              Computing historical cost replay — this may take a moment…
            </div>
          )}

          {replayPreview && !m.replayLoading && (
            <div className="space-y-4">
              {/* Summary cards */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                {[
                  { label: "Containers scanned", value: replayPreview.summary.containersScanned },
                  { label: "Suppliers scanned", value: replayPreview.summary.suppliersScanned },
                  {
                    label: "Safe to repair",
                    value: replayPreview.summary.safeSuppliers,
                    cls: "text-success-soft-foreground",
                  },
                  {
                    label: "Manual review",
                    value: replayPreview.summary.manualReviewSuppliers,
                    cls: "text-warning-soft-foreground",
                  },
                  {
                    label: "Source mismatches",
                    value: replayPreview.summary.sourceMismatches,
                    cls: replayPreview.summary.sourceMismatches > 0 ? "text-destructive-soft-foreground" : undefined,
                  },
                  { label: "Batches to update", value: replayPreview.summary.batchesToUpdate },
                  { label: "Bales to update", value: replayPreview.summary.balesToUpdate },
                  {
                    label: "Unresolved FX",
                    value: replayPreview.summary.unresolvedFx,
                    cls: replayPreview.summary.unresolvedFx > 0 ? "text-warning-soft-foreground" : undefined,
                  },
                ].map(({ label, value, cls }) => (
                  <div key={label} className="border rounded-md px-3 py-2 bg-card">
                    <div className={`text-lg font-bold tabular-nums ${cls || ""}`}>{value}</div>
                    <div className="text-xs text-muted-foreground">{label}</div>
                  </div>
                ))}
              </div>

              {replayPreview.summary.scanCoverageError && (
                <div className="border border-warning-soft-border bg-warning-soft rounded-md p-3 text-xs text-warning-soft-foreground">
                  <strong>Scan coverage mismatch:</strong> Some containers could not be included in the replay.
                  Containers scanned ({replayPreview.summary.containersScanned}) differs from universe (
                  {replayPreview.summary.totalReceivedContainers}). Check server logs for details.
                </div>
              )}

              {replayPreview.summary.missingDates > 0 && (
                <div className="border border-warning-soft-border bg-warning-soft rounded-md p-3 text-xs text-warning-soft-foreground">
                  <strong>{replayPreview.summary.missingDates} event(s)</strong> have no effective date and were placed
                  at the end of the timeline. These suppliers are marked as requiring manual review and will be skipped
                  by the automated repair.
                </div>
              )}

              {replayPreview.summary.quantityTimelineMismatches > 0 && (
                <div className="border border-warning-soft-border bg-warning-soft rounded-md p-3 text-xs text-warning-soft-foreground">
                  <strong>{replayPreview.summary.quantityTimelineMismatches} supplier(s)</strong> have a quantity
                  reconciliation mismatch — the event timeline's total kg doesn't match the raw stock remaining kg. This
                  usually means a batch consumed slightly more or fewer kg than what's recorded in the raw stock row.{" "}
                  Rows with <em>only</em> this issue can still be force-applied by checking them below.
                </div>
              )}

              {/* Supplier rows */}
              {replayPreview.supplierRows.length > 0 && (
                <div className="border rounded-md overflow-hidden bg-card shadow-xs">
                  <div className="bg-muted/50 px-3 py-1.5 text-xs font-medium text-muted-foreground flex items-center gap-2">
                    Supplier Timelines
                    <Badge variant="outline" className="text-[11px]">
                      {replayPreview.supplierRows.length} supplier(s)
                    </Badge>
                  </div>
                  {/* FIX 11: Select All / Clear controls */}
                  {(() => {
                    const safeIds = replayPreview.supplierRows.filter((s) => s.safeToRepair).map((s) => s.supplierId);
                    const forceableIds = replayPreview.supplierRows
                      .filter(
                        (s) =>
                          !s.safeToRepair && s.reasons.length === 1 && s.reasons[0] === "TIMELINE_QUANTITY_MISMATCH"
                      )
                      .map((s) => s.supplierId);
                    const totalSelectable = safeIds.length + forceableIds.length;
                    return totalSelectable > 0 ? (
                      <RawStockReplaySelectionControls
                        m={m}
                        safeIds={safeIds}
                        forceableIds={forceableIds}
                        selectedSupplierIds={selectedSupplierIds}
                        totalSelectable={totalSelectable}
                      />
                    ) : null;
                  })()}
                  <Table mobileLayout="cards">
                    <TableHeader>
                      <TableRow className="text-xs">
                        <TableHead className="w-8 ps-3"></TableHead>
                        <TableHead>Supplier</TableHead>
                        <TableHead className="text-end">Current rate</TableHead>
                        <TableHead className="text-end">Replay end rate</TableHead>
                        <TableHead className="text-end">Δ</TableHead>
                        <TableHead className="text-end">Sources</TableHead>
                        <TableHead className="text-end">Batches</TableHead>
                        <TableHead className="text-end">Bales</TableHead>
                        <TableHead>Status</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {replayPreview.supplierRows.map((s) => {
                        const delta = s.endingExpectedRate - s.currentStoredRate;
                        const isChecked = selectedSupplierIds.has(s.supplierId);
                        // A quantity-mismatch-only row can be force-applied (user acknowledges the gap).
                        const isForceAppliable =
                          !s.safeToRepair && s.reasons.length === 1 && s.reasons[0] === "TIMELINE_QUANTITY_MISMATCH";
                        const kgGap = Math.abs((s.replayRemainingKg ?? 0) - (s.authoritativeRemainingKg ?? 0));
                        const renderTableCell = () => <TableCell
                              className={`text-end font-mono ${Math.abs(delta) > 0.000001 ? (delta > 0 ? "text-destructive-soft-foreground" : "text-success-soft-foreground") : "text-muted-foreground"}`}
                            >
                              {delta > 0 ? "+" : ""}
                              {delta.toFixed(6)}
                            </TableCell>;
                        return (
                          <TableRow
                            key={s.supplierId}
                            className={`text-xs ${isForceAppliable && isChecked ? "bg-warning-soft" : ""}`}
                          >
                            {/* Checkbox: enabled for safe rows; also enabled (amber) for force-appliable rows */}
                            <TableCell className="ps-3">
                              <Checkbox
                                checked={isChecked}
                                disabled={!s.safeToRepair && !isForceAppliable}
                                className={
                                  isForceAppliable
                                    ? "border-warning data-[state=checked]:bg-amber-500 data-[state=checked]:border-warning"
                                    : ""
                                }
                                onCheckedChange={(v) => {
                                  const next = new Set(selectedSupplierIds);
                                  if (v) next.add(s.supplierId);
                                  else next.delete(s.supplierId);
                                  m.setSelectedSupplierIds(next);
                                  // DEFECT 3 FIX: Changing supplier selection invalidates the
                                  // prepared token — user must re-Prepare after changing scope.
                                  m.setPreparedReplayToken(null);
                                }}
                              />
                            </TableCell>
                            <TableCell className="font-medium">{s.supplierName}</TableCell>
                            <TableCell className="text-end font-mono">${s.currentStoredRate.toFixed(6)}</TableCell>
                            <TableCell className="text-end font-mono">${s.endingExpectedRate.toFixed(6)}</TableCell>
                            {renderTableCell()}
                            <TableCell className="text-end">{s.affectedSourceCount}</TableCell>
                            <TableCell className="text-end">{s.affectedBatchCount}</TableCell>
                            <TableCell className="text-end">{s.affectedBaleCount}</TableCell>
                            <TableCell>
                              {s.safeToRepair ? (
                                <Badge variant="success" className="text-[11px]">
                                  Safe
                                </Badge>
                              ) : isForceAppliable ? (
                                <div className="flex flex-col gap-0.5">
                                  <Badge variant="warning" className="text-[11px]">
                                    {s.reasons[0]}
                                  </Badge>
                                  <span className="text-[11px] text-muted-foreground">gap: {kgGap.toFixed(3)} kg</span>
                                </div>
                              ) : (
                                <Badge
                                  variant="destructive"
                                  className="bg-destructive-soft text-destructive-soft-foreground border-transparent text-[11px]"
                                >
                                  {s.reasons[0] || "Manual review"}
                                </Badge>
                              )}
                            </TableCell>
                          </TableRow>
                        );
                      })}
                    </TableBody>
                  </Table>
                </div>
              )}
              {/* Options and apply — show when there are safe suppliers OR force-appliable ones */}
              {(replayPreview.summary.safeSuppliers > 0 ||
                replayPreview.supplierRows.some(
                  (s) => !s.safeToRepair && s.reasons.length === 1 && s.reasons[0] === "TIMELINE_QUANTITY_MISMATCH"
                )) && (
                <RawStockReplayPrepareControls
                  replayPreview={replayPreview}
                  m={m}
                  selectedSupplierIds={selectedSupplierIds}
                />
              )}
              {resolveReplayPreviewSummarySafe(replayPreview)}

              {replayPreview.supplierRows.length === 0 && (
                <div className="text-sm text-muted-foreground py-12 text-center border rounded-md bg-card">
                  Nothing to fix — all supplier timelines are consistent with stored costs.
                </div>
              )}
            </div>
          )}
        </div>
      )}
    </>
  );
}
