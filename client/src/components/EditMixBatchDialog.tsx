import { formatNumber } from "@/lib/formatNumber";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Skeleton } from "@/components/ui/skeleton";
import { MixBatchRecordedDetailsDialog } from "./MixBatchRecordedDetailsDialog";
import { type EditMixBatchDialogProps } from "./editMixBatchSources";
import { useEditMixBatchDialogState } from "./useEditMixBatchDialogState";
import {
  EditMixBatchDialogMixBatchRecordedValuation,
  EditMixBatchDialogMixSourceEditReview,
  EditMixBatchDialogSection,
} from "./EditMixBatchDialogSection";
import { EditMixBatchTotals } from "./EditMixBatchTotals";
import { EditMixBatchDialogContent } from "./EditMixBatchDialogContent";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { mixbatchesCatalog } from "@/i18n/catalog/mixbatches";

export function EditMixBatchDialog(props: EditMixBatchDialogProps) {
  const { t } = useModuleTranslation(mixbatchesCatalog);
  const {
    addSourceType,
    availableBatchesForSource,
    availableSuppliers,
    batch,
    batchDate,
    batchName,
    belowUsed,
    blendedCostPerKg,
    currentSources,
    currentUsedKg,
    errorMessage,
    handleAddSource,
    handleRemoveSource,
    handleSourceIdChange,
    handleUpdateSourceWeight,
    hasMissingCurrentRates,
    hideCosts,
    historicalSourcesLocked,
    notes,
    onOpenChange,
    open,
    originalSupplierRates,
    previewMutation,
    readOnly,
    recordedBatchCost,
    saveMutation,
    savedSourceDifference,
    selectedSourceId,
    selectedSources,
    setAddSourceType,
    setBatchDate,
    setBatchName,
    setNotes,
    setSelectedSourceId,
    setSourceEditReason,
    setSourceReview,
    setWeightInput,
    sourceEditReason,
    sourceReview,
    sourcesChanged,
    sourcesError,
    sourcesLoading,
    totalCost,
    totalWeight,
    weightInput,
  } = useEditMixBatchDialogState(props);

  // Reuse the Raw Materials mix-batch dialog as a safe historical viewer in
  // Production Overview. Display saved source rows, not today's supplier rates:
  // supplier cost/kg can legitimately change after the original mix.
  if (readOnly) {
    return (
      <MixBatchRecordedDetailsDialog
        batch={batch}
        open={open}
        onOpenChange={onOpenChange}
        hideCosts={hideCosts}
        errorMessage={errorMessage}
        currentSources={currentSources}
        sourcesLoading={sourcesLoading}
        sourcesError={sourcesError}
        recordedBatchCost={recordedBatchCost}
      />
    );
  }

  const renderButton = () => (
    <Button
      onClick={() => saveMutation.mutate()}
      disabled={
        saveMutation.isPending ||
        previewMutation.isPending ||
        !!sourcesError ||
        !currentSources ||
        selectedSources.length === 0 ||
        (sourcesChanged && (!sourceReview?.allowed || !sourceReview.reviewHash))
      }
      data-testid="button-save-edit"
    >
      {saveMutation.isPending
        ? t("mixbatches.saving")
        : sourcesChanged
          ? t("mixbatches.applyReviewedChanges")
          : t("mixbatches.save")}
    </Button>
  );
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-4xl max-h-[90vh] overflow-y-auto">
        <EditMixBatchDialogHeader batch={batch} currentUsedKg={currentUsedKg} />

        {sourcesLoading ? (
          <div className="space-y-3 py-4">
            <Skeleton className="h-10 w-full" />
            <Skeleton className="h-10 w-full" />
            <Skeleton className="h-24 w-full" />
          </div>
        ) : (
          <div className="space-y-6">
            {/* Historical snapshot. It never uses the live raw-stock supplier rate. */}
            <EditMixBatchDialogMixBatchRecordedValuation
              currentSources={currentSources}
              recordedBatchCost={recordedBatchCost}
              savedSourceDifference={savedSourceDifference}
            />
            {/* Name / Date row */}
            <div className="grid grid-cols-1 min-[480px]:grid-cols-2 gap-4">
              <div className="space-y-2">
                <Label>{t("mixbatches.batchName")}</Label>
                <Input
                  value={batchName}
                  onChange={(e) => setBatchName(e.target.value)}
                  placeholder={batch?.batchCode || ""}
                  data-testid="input-edit-batch-name"
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="edit-mix-batch-date">{t("mixbatches.batchDate")}</Label>
                <Input
                  id="edit-mix-batch-date"
                  type="date"
                  value={batchDate}
                  onChange={(e) => {
                    setBatchDate(e.target.value);
                    setSourceReview(null);
                  }}
                  data-testid="input-edit-batch-date"
                />
              </div>
            </div>

            <EditMixBatchDialogSection
              addSourceType={addSourceType}
              availableBatchesForSource={availableBatchesForSource}
              availableSuppliers={availableSuppliers}
              handleAddSource={handleAddSource}
              handleSourceIdChange={handleSourceIdChange}
              historicalSourcesLocked={historicalSourcesLocked}
              selectedSourceId={selectedSourceId}
              setAddSourceType={setAddSourceType}
              setSelectedSourceId={setSelectedSourceId}
              setWeightInput={setWeightInput}
              weightInput={weightInput}
            />

            {/* Sources table */}
            {selectedSources.length > 0 && (
              <EditMixBatchDialogContent
                handleRemoveSource={handleRemoveSource}
                handleUpdateSourceWeight={handleUpdateSourceWeight}
                historicalSourcesLocked={historicalSourcesLocked}
                originalSupplierRates={originalSupplierRates}
                selectedSources={selectedSources}
              />
            )}

            <EditMixBatchTotals
              {...{
                belowUsed,
                blendedCostPerKg,
                currentUsedKg,
                hasMissingCurrentRates,
                historicalSourcesLocked,
                recordedBatchCost,
                totalCost,
                totalWeight,
              }}
            />

            {sourcesChanged && (
              <EditMixBatchDialogMixSourceEditReview
                setSourceEditReason={setSourceEditReason}
                setSourceReview={setSourceReview}
                sourceEditReason={sourceEditReason}
                sourceReview={sourceReview}
              />
            )}

            {/* Notes */}
            <div className="space-y-2">
              <Label>{t("mixbatches.notes")}</Label>
              <Textarea
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder={t("mixbatches.optionalNotes")}
                rows={2}
                data-testid="input-edit-batch-notes"
              />
            </div>
            <div className="flex flex-wrap justify-end gap-2">
              <Button variant="outline" onClick={() => onOpenChange(false)} data-testid="button-cancel-edit">
                {t("mixbatches.cancel")}
              </Button>
              {sourcesChanged && (
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => previewMutation.mutate()}
                  disabled={
                    previewMutation.isPending ||
                    saveMutation.isPending ||
                    !currentSources ||
                    selectedSources.length === 0
                  }
                  data-testid="button-preview-source-edit"
                >
                  {previewMutation.isPending ? t("mixbatches.reviewing") : t("mixbatches.reviewSourceChanges")}
                </Button>
              )}
              {renderButton()}
            </div>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}

function EditMixBatchDialogHeader({
  batch,
  currentUsedKg,
}: {
  batch: ReturnType<typeof useEditMixBatchDialogState>["batch"];
  currentUsedKg: ReturnType<typeof useEditMixBatchDialogState>["currentUsedKg"];
}) {
  const { tNode } = useModuleTranslation(mixbatchesCatalog);
  return (
    <DialogHeader>
      <DialogTitle>{tNode("mixbatches.editMixBatch", { batchCode: batch?.batchCode })}</DialogTitle>
      <DialogDescription>
        {tNode("mixbatches.recordedHistorical", { currentUsedKg: formatNumber(currentUsedKg) })}
      </DialogDescription>
    </DialogHeader>
  );
}
