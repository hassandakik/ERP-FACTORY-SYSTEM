/** The questions before scans leave a truck: many at once, or one corrected scan. */
import { ConfirmDialog } from "@/components/ConfirmDialog";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryLoadingCatalog } from "@/i18n/catalog/factory-loading";
import type { useFactoryLoadingDispatchScannerState } from "./useFactoryLoadingDispatchScannerState";

type ScannerState = ReturnType<typeof useFactoryLoadingDispatchScannerState>;
type BulkProps = Pick<
  ScannerState,
  "active" | "activeSelection" | "bulkBusy" | "bulkMode" | "canCorrect" | "pendingCount" | "removeBulk" | "setBulkMode"
>;
type ScanProps = Pick<ScannerState, "canCorrect" | "correcting" | "correction" | "removeScan" | "setCorrection">;

export function ScanRemovalQuestions(props: BulkProps & ScanProps) {
  return (
    <>
      <BulkRemovalQuestion {...props} />
      <ScanCorrectionQuestion {...props} />
    </>
  );
}

function BulkRemovalQuestion({
  active,
  activeSelection,
  bulkBusy,
  bulkMode,
  canCorrect,
  pendingCount,
  removeBulk,
  setBulkMode,
}: BulkProps) {
  const { t, tNode } = useModuleTranslation(factoryLoadingCatalog);
  return (
    <ConfirmDialog
      open={bulkMode !== null}
      onOpenChange={(open) => !open && setBulkMode(null)}
      tone="destructive"
      title={
        bulkMode === "all"
          ? t("factory-loading.deleteAllVerifiedScans")
          : t("factory-loading.deleteSelectedVerifiedScans")
      }
      description={tNode("factory-loading.theOperationIsAtomic", {
        value:
          bulkMode === "all"
            ? t("factory-loading.thisRemovesAllActive", { count: String(active.length) })
            : t("factory-loading.thisRemovesSelectedActive", { count: String(activeSelection.length) }),
      })}
      confirmText={bulkMode === "all" ? t("factory-loading.deleteAllScans") : t("factory-loading.deleteSelectedScans")}
      cancelText={t("factory-loading.cancel")}
      confirmButtonTestId="button-confirm-bulk-dispatch-removal"
      confirmDisabled={!canCorrect || pendingCount > 0 || (bulkMode === "selected" && activeSelection.length === 0)}
      loading={bulkBusy}
      onConfirm={removeBulk}
    />
  );
}

function ScanCorrectionQuestion({ canCorrect, correcting, correction, removeScan, setCorrection }: ScanProps) {
  const { t, tNode } = useModuleTranslation(factoryLoadingCatalog);
  return (
    <ConfirmDialog
      open={Boolean(correction)}
      onOpenChange={(open) => !open && setCorrection(null)}
      tone="destructive"
      title={t("factory-loading.correctDispatchVerification")}
      description={tNode("factory-loading.removeFromActiveTruck", {
        baleReference: correction?.baleReference || t("factory-loading.thisBale"),
      })}
      confirmText={t("factory-loading.removeVerification")}
      cancelText={t("factory-loading.cancel")}
      confirmButtonTestId="button-confirm-dispatch-correction"
      confirmDisabled={!canCorrect || !correction}
      loading={correcting}
      onConfirm={removeScan}
    />
  );
}
