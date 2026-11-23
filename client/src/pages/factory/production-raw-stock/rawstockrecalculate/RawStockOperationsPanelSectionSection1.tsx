// Extracted from ./RawStockOperationsPanelSection.tsx
import { CheckCircle2, Layers } from "lucide-react";
import { Button } from "@/components/ui/button";
import type { RecalcRow } from "@/pages/factory/production-raw-stock/rawstockrecalculate/types";
import type { UseMutationResult } from "@tanstack/react-query";
import type { RecalcApplyResponse } from "@/pages/factory/production-raw-stock/rawstockrecalculate/types";

export function RawStockOperationsPanelSectionSection1({
  partialOffloadCandidates,
  applyMutation,
  handleFixPartialOffloads,
  selected,
  handleApply,
}: {
  partialOffloadCandidates: RecalcRow[];
  applyMutation: UseMutationResult<
    RecalcApplyResponse,
    unknown,
    { containerIds: number[]; includeCompletedBatches: boolean; includeHistoricalContainers: boolean },
    unknown
  >;
  handleFixPartialOffloads: () => void;
  selected: Set<number>;
  handleApply: () => void;
}) {
  return (
    <div className="flex items-center justify-between gap-2 flex-wrap">
      <div>
        {partialOffloadCandidates.length > 0 && (
          <Button
            size="sm"
            variant="outline"
            disabled={applyMutation.isPending}
            onClick={handleFixPartialOffloads}
            title="Apply the correct fixed landed cost/kg to all PARTIALLY_RECEIVED containers with a changed cost and resolved FX rate — uses includeHistoricalContainers + includeCompletedBatches."
            className="gap-2 text-blue-700 border-blue-400/50 hover:bg-blue-500/10"
          >
            <Layers className="h-3.5 w-3.5" />
            {applyMutation.isPending ? "Applying..." : `Fix All Partial Offloads (${partialOffloadCandidates.length})`}
          </Button>
        )}
      </div>
      <Button
        size="sm"
        disabled={selected.size === 0 || applyMutation.isPending}
        onClick={handleApply}
        className="gap-2 bg-emerald-600 hover:bg-emerald-700 text-white"
      >
        <CheckCircle2 className="h-3.5 w-3.5" />
        {applyMutation.isPending ? "Applying..." : `Apply Selected (${selected.size})`}
      </Button>
    </div>
  );
}
