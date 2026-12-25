import { TableCell } from "@/components/ui/table";
import { ViewUsd } from "@/components/ViewUsd";
import type { useEditMixBatchDialogState } from "./useEditMixBatchDialogState";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { mixbatchesCatalog } from "@/i18n/catalog/mixbatches";

type State = ReturnType<typeof useEditMixBatchDialogState>;

export function EditMixBatchSourceRateCell({
  sel,
  historicalSourcesLocked,
  originalSupplierRates,
}: Pick<State, "historicalSourcesLocked" | "originalSupplierRates"> & { sel: State["selectedSources"][number] }) {
  const { t } = useModuleTranslation(mixbatchesCatalog);
  const recordedRate = originalSupplierRates.get(sel.sourceId);
  return (
    <TableCell className="text-end">
      {sel.type === "supplier" ? (
        <div className="text-end">
          <span
            className="font-mono text-xs text-muted-foreground"
            data-testid={`text-cost-per-kg-${sel.type}-${sel.sourceId}`}
            title={historicalSourcesLocked ? t("mixbatches.recordedWeighted") : t("mixbatches.currentSupplierRate")}
          >
            <ViewUsd value={sel.costPerKg} precision={4} />
          </span>
          {!historicalSourcesLocked && recordedRate !== undefined && (
            <div className="text-[11px] text-muted-foreground" title={t("mixbatches.savedWeightedAverage")}>
              {t("mixbatches.recorded")} <ViewUsd value={recordedRate} precision={4} />
            </div>
          )}
        </div>
      ) : (
        <span
          className="font-mono text-xs text-muted-foreground"
          title={t("mixbatches.recordedCostUpstream")}
          data-testid={`text-cost-per-kg-${sel.type}-${sel.sourceId}`}
        >
          <ViewUsd value={sel.costPerKg} precision={4} />
        </span>
      )}
    </TableCell>
  );
}
