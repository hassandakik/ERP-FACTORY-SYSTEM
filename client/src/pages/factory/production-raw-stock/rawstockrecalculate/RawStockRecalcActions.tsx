// Extracted from ./RawStockOperationsPanelSection.tsx
import { CheckCircle2, Layers } from "lucide-react";
import { Button } from "@/components/ui/button";
import type { RecalcRow } from "@/pages/factory/production-raw-stock/rawstockrecalculate/types";
import type { UseMutationResult } from "@tanstack/react-query";
import type { RecalcApplyResponse } from "@/pages/factory/production-raw-stock/rawstockrecalculate/types";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryRawCatalog } from "@/i18n/catalog/factory-raw";

export function RawStockRecalcActions({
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
  const { t } = useModuleTranslation(factoryRawCatalog);
  return (
    <div className="flex items-center justify-between gap-2 flex-wrap">
      <div>
        {partialOffloadCandidates.length > 0 && (
          <Button
            size="sm"
            variant="outline"
            disabled={applyMutation.isPending}
            onClick={handleFixPartialOffloads}
            title={t("factory-raw.applyTheCorrectFixed")}
            className="gap-2 text-blue-700 border-blue-400/50 hover:bg-blue-500/10"
          >
            <Layers className="h-3.5 w-3.5" />
            {applyMutation.isPending
              ? t("factory-raw.applying")
              : t("factory-raw.fixAllPartialOffloads", { count: String(partialOffloadCandidates.length) })}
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
        {applyMutation.isPending
          ? t("factory-raw.applying")
          : t("factory-raw.applySelected", { size: String(selected.size) })}
      </Button>
    </div>
  );
}
