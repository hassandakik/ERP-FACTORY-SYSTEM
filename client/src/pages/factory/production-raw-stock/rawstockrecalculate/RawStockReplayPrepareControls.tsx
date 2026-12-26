// Extracted from ./RawStockReplayTab.tsx
import { ShieldCheck } from "lucide-react";
import { Button } from "@/components/ui/button";
import type { RawStockReplayPanelModel } from "./RawStockReplayPanelModel";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryRawCatalog } from "@/i18n/catalog/factory-raw";

export function RawStockReplayPrepareControls({
  m,
  selectedSupplierIds,
}: {
  m: RawStockReplayPanelModel;
  selectedSupplierIds: Set<number>;
}) {
  const { t } = useModuleTranslation(factoryRawCatalog);
  return (
    <div className="space-y-2 pt-2">
      {/* FIX 12: "Prepare" fires the dry-run mutation only.
                      The confirm dialog is opened by the mutation's onSuccess handler
                      after the token is stored in state — ensuring every apply uses
                      a freshly-signed token that was reviewed before clicking Apply. */}
      <div className="flex items-center justify-between gap-2">
        {selectedSupplierIds.size === 0 && (
          <span className="text-xs text-warning-soft-foreground">{t("factory-raw.selectAtLeastOne")}</span>
        )}
        <div className="ms-auto">
          <Button
            size="sm"
            disabled={
              m.replayPrepareMutation.isPending || m.replayApplyMutation.isPending || selectedSupplierIds.size === 0
            }
            onClick={() => {
              m.wrapAdminAction(
                () => {
                  m.replayPrepareMutation.mutate({
                    supplierIds: Array.from(selectedSupplierIds),
                    includeCompletedBatches: m.includeCompletedBatches,
                  });
                },
                t("factory-raw.prepareHistoricalCostReplay", { size: String(selectedSupplierIds.size) })
              );
            }}
            className="gap-2 bg-emerald-600 hover:bg-emerald-700 text-white"
          >
            <ShieldCheck className="h-3.5 w-3.5" />
            {m.replayPrepareMutation.isPending
              ? t("factory-raw.preparing")
              : t("factory-raw.prepareHistoricalReplaySupplie", { size: String(selectedSupplierIds.size) })}
          </Button>
        </div>
      </div>
    </div>
  );
}
