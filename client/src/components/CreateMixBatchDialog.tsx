import type { DialogMode } from "./CreateMixBatchDialogTypes";
import { formatNumber } from "@/lib/format";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import type { CreateMixBatchDialogProps } from "./CreateMixBatchDialogTypes";
import { useCreateMixBatchDialogState } from "./useCreateMixBatchDialogState";
import { CreateMixBatchDialogSection } from "./CreateMixBatchDialogSection";
import { ViewUsd } from "@/components/ViewUsd";
import { CreateMixBatchDialogContent } from "./CreateMixBatchDialogContent";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { mixbatchesCatalog, mixbatchesText } from "@/i18n/catalog/mixbatches";
import { FormDialog } from "@/components/form-dialog/FormDialog";
import { newMixBatch } from "./createMixBatchForm";
import { ProductionTargetTier, TopUpBatchPicker, TopUpDateField, BatchNotesField } from "./CreateMixBatchFields";

export function CreateMixBatchDialog(props: CreateMixBatchDialogProps) {
  const { t } = useModuleTranslation(mixbatchesCatalog);
  const {
    activeBatchesForTopup,
    addSourceType,
    automaticTargetTons,
    availableBatchesForSource,
    availableSuppliers,
    batchDate,
    batchName,
    blendedCostPerKg,
    canSubmitMode,
    createMutation,
    form,
    handleAddSource,
    handleClose,
    handleRemoveSource,
    handleSourceIdChange,
    hasAnySources,
    isPending,
    mode,
    open,
    recordChanges,
    selectedSourceId,
    selectedSources,
    setAddSourceType,
    setBatchDate,
    setBatchName,
    setMode,
    setSelectedSourceId,
    setTargetBatchId,
    setWeightInput,
    targetBatchId,
    tierText,
    topUpMutation,
    totalCost,
    totalWeight,
    weightInput,
  } = useCreateMixBatchDialogState(props);

  return (
    <FormDialog
      open={open}
      onOpenChange={handleClose}
      contentClassName="max-w-4xl max-h-[90vh] overflow-y-auto"
      bodyClassName="gap-6"
      form={form}
      resetValues={newMixBatch}
      title={mode === "topup" ? t("mixbatches.addExistingBatch") : t("mixbatches.createMixBatch")}
      description={mode === "topup" ? t("mixbatches.selectWhichBatchAdd") : t("mixbatches.combineSupplierRaw")}
      onSubmit={() => (mode === "topup" ? topUpMutation.mutateAsync() : createMutation.mutateAsync())}
      otherErrors="caller"
      submitKey="none"
      submit={{
        label: submissionLabel(false, mode),
        pendingLabel: submissionLabel(true, mode),
        hidden: !canSubmitMode,
        disabled: !hasAnySources || (mode === "topup" && !targetBatchId),
        testId: "button-submit",
      }}
      pending={isPending}
      cancel={{ testId: "button-cancel" }}
    >
      {/* Mode toggle */}
      <div className="flex gap-2">
        <Button
          type="button"
          variant={mode === "new" ? "default" : "outline"}
          size="sm"
          onClick={() => {
            setMode("new");
            setTargetBatchId("");
          }}
          data-testid="button-mode-new"
        >
          {t("mixbatches.newBatch")}
        </Button>
        {recordChanges.allowed && (
          <Button
            type="button"
            variant={mode === "topup" ? "default" : "outline"}
            size="sm"
            onClick={() => setMode("topup")}
            data-testid="button-mode-topup"
          >
            {t("mixbatches.addExistingBatch")}
          </Button>
        )}
      </div>

      <ProductionTargetTier
        automaticTargetTons={automaticTargetTons}
        mode={mode}
        tierText={tierText}
        totalWeight={totalWeight}
      />

      {/* Top-up: pick target batch */}
      <TopUpBatchPicker
        activeBatchesForTopup={activeBatchesForTopup}
        mode={mode}
        setTargetBatchId={setTargetBatchId}
        targetBatchId={targetBatchId}
      />

      {/* New batch: name + date */}
      {mode === "new" && <BatchIdentityFields {...{ batchName, setBatchName, batchDate, setBatchDate }} />}

      {/* Top-up: operation date */}
      <TopUpDateField batchDate={batchDate} mode={mode} setBatchDate={setBatchDate} />

      <CreateMixBatchDialogSection
        addSourceType={addSourceType}
        availableBatchesForSource={availableBatchesForSource}
        availableSuppliers={availableSuppliers}
        handleAddSource={handleAddSource}
        handleSourceIdChange={handleSourceIdChange}
        selectedSourceId={selectedSourceId}
        setAddSourceType={setAddSourceType}
        setSelectedSourceId={setSelectedSourceId}
        setWeightInput={setWeightInput}
        weightInput={weightInput}
      />

      {selectedSources.length > 0 && (
        <CreateMixBatchDialogContent handleRemoveSource={handleRemoveSource} selectedSources={selectedSources} />
      )}

      <div className="grid grid-cols-1 gap-3 rounded-md bg-muted p-4 min-[480px]:grid-cols-3 sm:gap-4">
        <TotalWeightSection totalWeight={totalWeight} />
        <div>
          <p className="text-sm text-muted-foreground">{t("mixbatches.totalCost")}</p>
          <p className="text-2xl font-bold font-mono" data-testid="text-total-cost">
            <ViewUsd value={totalCost} precision={[0, 2]} />
          </p>
        </div>
        <div>
          <p className="text-sm text-muted-foreground">{t("mixbatches.blendedCostKg")}</p>
          <p className="text-2xl font-bold font-mono" data-testid="text-cost-per-kg">
            <ViewUsd value={blendedCostPerKg} precision={4} />
          </p>
        </div>
      </div>

      <BatchNotesField mode={mode} form={form} />
    </FormDialog>
  );
}

function TotalWeightSection({
  totalWeight,
}: {
  totalWeight: ReturnType<typeof useCreateMixBatchDialogState>["totalWeight"];
}) {
  const { t, tNode } = useModuleTranslation(mixbatchesCatalog);
  return (
    <div>
      <p className="text-sm text-muted-foreground">{t("mixbatches.totalWeight")}</p>
      <p className="text-2xl font-bold font-mono" data-testid="text-total-weight">
        {tNode("mixbatches.kg", { totalWeight: formatNumber(totalWeight) })}
      </p>
    </div>
  );
}

function submissionLabel(isPending: boolean, mode: DialogMode) {
  return isPending
    ? mode === "topup"
      ? "Adding..."
      : "Creating..."
    : mode === "topup"
      ? mixbatchesText("mixbatches.addToBatch")
      : mixbatchesText("mixbatches.createBatch");
}

function BatchIdentityFields({
  batchName,
  setBatchName,
  batchDate,
  setBatchDate,
}: Pick<ReturnType<typeof useCreateMixBatchDialogState>, "batchName" | "setBatchName" | "batchDate" | "setBatchDate">) {
  const { t } = useModuleTranslation(mixbatchesCatalog);
  return (
    <div className="grid grid-cols-1 min-[480px]:grid-cols-2 gap-4">
      <div className="space-y-2">
        <Label htmlFor="batch-name">{t("mixbatches.batchNameOptional")}</Label>
        <Input
          value={batchName}
          onChange={(e) => setBatchName(e.target.value)}
          placeholder={t("mixbatches.eGCyprusSpain")}
          id="batch-name"
          data-testid="input-batch-name"
        />
      </div>
      <div className="space-y-2">
        <Label htmlFor="batch-date">{t("mixbatches.batchDate")}</Label>
        <Input
          type="date"
          value={batchDate}
          onChange={(e) => setBatchDate(e.target.value)}
          id="batch-date"
          data-testid="input-batch-date"
        />
      </div>
    </div>
  );
}
