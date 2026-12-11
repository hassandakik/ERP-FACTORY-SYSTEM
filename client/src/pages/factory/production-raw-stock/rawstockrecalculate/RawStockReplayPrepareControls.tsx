// Extracted from ./RawStockReplayTab.tsx
import { ShieldCheck } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import type { RawStockReplayPanelModel } from "./RawStockReplayPanelModel";
import type { HistoricalReplayResult } from "@/pages/factory/production-raw-stock/rawstockrecalculate/types";

export function RawStockReplayPrepareControls({
  replayPreview,
  m,
  selectedSupplierIds,
}: {
  replayPreview: HistoricalReplayResult;
  m: { m: RawStockReplayPanelModel }["m"];
  selectedSupplierIds: Set<number>;
}) {
  return (
    <div className="space-y-2 pt-2">
      {/* includeFinalizedBales toggle */}
      {(replayPreview.summary.finalizedBalesToUpdate ?? 0) > 0 && (
        <div className="flex items-center gap-2 text-xs text-muted-foreground border rounded-md px-3 py-2 bg-warning-soft border-warning-soft-border">
          <Checkbox
            id="include-finalized-bales"
            checked={m.includeFinalizedBales}
            onCheckedChange={(v) => m.setIncludeFinalizedBales(Boolean(v))}
          />
          <label htmlFor="include-finalized-bales" className="cursor-pointer font-medium text-warning-soft-foreground">
            Also update {replayPreview.summary.finalizedBalesToUpdate} finalized bale(s) (sold / dispatched / invoiced)
          </label>
        </div>
      )}
      {/* FIX 12: "Prepare" fires the dry-run mutation only.
                      The confirm dialog is opened by the mutation's onSuccess handler
                      after the token is stored in state — ensuring every apply uses
                      a freshly-signed token that was reviewed before clicking Apply. */}
      <div className="flex items-center justify-between gap-2">
        {selectedSupplierIds.size === 0 && (
          <span className="text-xs text-warning-soft-foreground">Select at least one supplier above to enable Prepare.</span>
        )}
        {selectedSupplierIds.size > 0 &&
          (() => {
            const forceableSelected = replayPreview.supplierRows.filter(
              (s) =>
                !s.safeToRepair &&
                s.reasons.length === 1 &&
                s.reasons[0] === "TIMELINE_QUANTITY_MISMATCH" &&
                selectedSupplierIds.has(s.supplierId)
            );
            return forceableSelected.length > 0 ? (
              <span className="text-xs text-warning-soft-foreground">
                ⚠ {forceableSelected.length} quantity-mismatch supplier(s) will be force-applied — rates are computed
                from an incomplete timeline.
              </span>
            ) : null;
          })()}
        <div className="ms-auto">
          <Button
            size="sm"
            disabled={
              m.replayPrepareMutation.isPending || m.replayApplyMutation.isPending || selectedSupplierIds.size === 0
            }
            onClick={() => {
              const allSelected = Array.from(selectedSupplierIds);
              const safeSelected = allSelected.filter((id) =>
                replayPreview.supplierRows.some((s) => s.supplierId === id && s.safeToRepair)
              );
              const forceSelected = allSelected.filter((id) =>
                replayPreview.supplierRows.some(
                  (s) =>
                    s.supplierId === id &&
                    !s.safeToRepair &&
                    s.reasons.length === 1 &&
                    s.reasons[0] === "TIMELINE_QUANTITY_MISMATCH"
                )
              );
              m.wrapAdminAction(() => {
                m.replayPrepareMutation.mutate({
                  supplierIds: safeSelected,
                  forceSupplierIds: forceSelected,
                  includeCompletedBatches: m.includeCompletedBatches,
                  includeFinalizedBales: m.includeFinalizedBales,
                });
              }, `Prepare historical cost replay for ${selectedSupplierIds.size} selected supplier(s) — a signed review token will be issued before any data is written.`);
            }}
            className="gap-2 bg-emerald-600 hover:bg-emerald-700 text-white"
          >
            <ShieldCheck className="h-3.5 w-3.5" />
            {m.replayPrepareMutation.isPending
              ? "Preparing…"
              : `Prepare Historical Replay (${selectedSupplierIds.size} supplier(s))`}
          </Button>
        </div>
      </div>
    </div>
  );
}
