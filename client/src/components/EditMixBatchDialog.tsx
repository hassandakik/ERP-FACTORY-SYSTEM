import { formatNumber } from "@/lib/format";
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
import { FormDialog } from "@/components/form-dialog/FormDialog";

/** Changed sources are saved only with the review the server allowed. */
function saveBlocked(
  state: Pick<
    ReturnType<typeof useEditMixBatchDialogState>,
    "previewMutation" | "sourcesError" | "currentSources" | "selectedSources" | "sourcesChanged" | "sourceReview"
  >
) {
  if (state.previewMutation.isPending || state.sourcesError || !state.currentSources) return true;
  if (state.selectedSources.length === 0) return true;
  return state.sourcesChanged && !(state.sourceReview?.allowed && state.sourceReview.reviewHash);
}

export function EditMixBatchDialog(props: EditMixBatchDialogProps) {
  const { t, tNode } = useModuleTranslation(mixbatchesCatalog);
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
    form,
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

  return (
    <FormDialog
      open={open}
      onOpenChange={onOpenChange}
      contentClassName="max-w-4xl max-h-[90vh] overflow-y-auto"
      form={form}
      resetValues={() => form.getValues()}
      title={tNode("mixbatches.editMixBatch", { batchCode: batch?.batchCode })}
      description={tNode("mixbatches.recordedHistorical", { currentUsedKg: formatNumber(currentUsedKg) })}
      onSubmit={() => saveMutation.mutateAsync()}
      otherErrors="caller"
      submitKey="none"
      cancel={{ hidden: sourcesLoading, testId: "button-cancel-edit" }}
      submit={{
        hidden: sourcesLoading,
        label: sourcesChanged ? t("mixbatches.applyReviewedChanges") : t("mixbatches.save"),
        pendingLabel: t("mixbatches.saving"),
        disabled: saveBlocked({
          previewMutation,
          sourcesError,
          currentSources,
          selectedSources,
          sourcesChanged,
          sourceReview,
        }),
        testId: "button-save-edit",
      }}
      pending={saveMutation.isPending}
      extraActions={
        sourcesChanged &&
        !sourcesLoading && (
          <ReviewSourcesButton
            currentSources={currentSources}
            previewMutation={previewMutation}
            saveMutation={saveMutation}
            selectedSources={selectedSources}
          />
        )
      }
    >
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
          <EditMixBatchNameDate
            batch={batch}
            batchDate={batchDate}
            batchName={batchName}
            setBatchDate={setBatchDate}
            setBatchName={setBatchName}
            setSourceReview={setSourceReview}
          />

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
        </div>
      )}
    </FormDialog>
  );
}

/** Asks the server what a change of sources would do before it can be saved. */
function ReviewSourcesButton({
  currentSources,
  previewMutation,
  saveMutation,
  selectedSources,
}: Pick<
  ReturnType<typeof useEditMixBatchDialogState>,
  "currentSources" | "previewMutation" | "saveMutation" | "selectedSources"
>) {
  const { t } = useModuleTranslation(mixbatchesCatalog);
  return (
    <Button
      type="button"
      variant="outline"
      onClick={() => previewMutation.mutate()}
      disabled={saveMutation.isPending || !currentSources || selectedSources.length === 0}
      isLoading={previewMutation.isPending && t("mixbatches.reviewing")}
      data-testid="button-preview-source-edit"
    >
      {t("mixbatches.reviewSourceChanges")}
    </Button>
  );
}

/** Name and date of the batch. */
function EditMixBatchNameDate({
  batch,
  batchDate,
  batchName,
  setBatchDate,
  setBatchName,
  setSourceReview,
}: Pick<
  ReturnType<typeof useEditMixBatchDialogState>,
  "batch" | "batchDate" | "batchName" | "setBatchDate" | "setBatchName" | "setSourceReview"
>) {
  const { t } = useModuleTranslation(mixbatchesCatalog);
  return (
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
  );
}
