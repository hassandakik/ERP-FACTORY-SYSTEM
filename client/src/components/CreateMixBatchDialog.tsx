import type { DialogMode } from "./CreateMixBatchDialogTypes";
import { formatNumber } from "@/lib/formatNumber";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { MIX_BATCH_TARGET_OPTIONS } from "@/pages/factory/production-raw-stock/mixBatchCategoryTargets";
import type { CreateMixBatchDialogProps } from "./CreateMixBatchDialogTypes";
import { useCreateMixBatchDialogState } from "./useCreateMixBatchDialogState";
import { CreateMixBatchDialogSection } from "./CreateMixBatchDialogSection";
import { ViewUsd } from "@/components/ViewUsd";
import { CreateMixBatchDialogContent } from "./CreateMixBatchDialogContent";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { mixbatchesCatalog, mixbatchesText } from "@/i18n/catalog/mixbatches";

export function CreateMixBatchDialog(props: CreateMixBatchDialogProps) {
  const { t, tNode } = useModuleTranslation(mixbatchesCatalog);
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
    handleAddSource,
    handleClose,
    handleRemoveSource,
    handleSourceIdChange,
    hasAnySources,
    isPending,
    mode,
    notes,
    open,
    recordChanges,
    selectedSourceId,
    selectedSources,
    setAddSourceType,
    setBatchDate,
    setBatchName,
    setMode,
    setNotes,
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

  const renderButton = () => (
    <div className="flex justify-end gap-2">
      <Button type="button" variant="outline" onClick={handleClose} data-testid="button-cancel">
        {t("mixbatches.cancel")}
      </Button>
      {canSubmitMode && (
        <Button
          onClick={() => (mode === "topup" ? topUpMutation.mutate() : createMutation.mutate())}
          disabled={isPending || !hasAnySources || (mode === "topup" && !targetBatchId)}
          data-testid="button-submit"
        >
          {submissionLabel(isPending, mode)}
        </Button>
      )}
    </div>
  );
  return (
    <Dialog open={open} onOpenChange={handleClose}>
      <DialogContent className="max-w-4xl max-h-[90vh] overflow-y-auto">
        <BatchDialogHeader mode={mode} />

        <div className="space-y-6">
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

          {mode === "new" && (
            <div className="space-y-2" data-testid="mix-batch-production-target-selector">
              <div className="flex flex-wrap items-center gap-2">
                <Label>{tierText("productionTarget")}</Label>
                <span
                  role="status"
                  className="text-xs text-muted-foreground"
                  data-testid="mix-batch-production-target-status"
                >
                  {totalWeight > 0
                    ? tierText("tierLabel", { kg: formatNumber(totalWeight), ton: automaticTargetTons })
                    : tierText("selectSources")}
                </span>
              </div>
              <div
                className="inline-flex max-w-full rounded-md border border-border bg-muted/40 p-1 gap-1"
                role="group"
                aria-label={t("mixbatches.automatically")}
              >
                {MIX_BATCH_TARGET_OPTIONS.map((tons) => (
                  <span
                    key={tons}
                    aria-current={automaticTargetTons === tons ? "true" : undefined}
                    className={
                      automaticTargetTons === tons
                        ? "flex min-h-9 min-w-20 items-center justify-center rounded-md bg-primary px-3 text-sm font-semibold text-primary-foreground shadow-sm"
                        : "flex min-h-9 min-w-20 items-center justify-center rounded-md px-3 text-sm font-semibold text-muted-foreground"
                    }
                    data-testid={`mix-batch-target-${tons}`}
                  >
                    {tierText("tons", { ton: tons })}
                  </span>
                ))}
              </div>
              <p className="text-xs text-muted-foreground">{tierText("advances")}</p>
            </div>
          )}

          {/* Top-up: pick target batch */}
          {mode === "topup" && (
            <div className="space-y-2">
              <Label>{t("mixbatches.selectBatchAdd")}</Label>
              <Select value={targetBatchId} onValueChange={setTargetBatchId}>
                <SelectTrigger aria-label={t("mixbatches.selectBatchAdd")} data-testid="select-target-batch">
                  <SelectValue placeholder={t("mixbatches.pickBatch")} />
                </SelectTrigger>
                <SelectContent>
                  {activeBatchesForTopup.map((b) => {
                    const remaining = parseFloat(b.totalWeightKg) - parseFloat(b.usedKg);
                    return (
                      <SelectItem key={b.id} value={b.id.toString()}>
                        {tNode("mixbatches.kgRemaining", {
                          name: b.name || b.batchCode,
                          remaining: formatNumber(remaining),
                        })}{" "}
                        <ViewUsd value={parseFloat(b.costPerKg)} precision={4} />
                        /kg
                      </SelectItem>
                    );
                  })}
                  {activeBatchesForTopup.length === 0 && (
                    <SelectItem value="__none__" disabled>
                      {t("mixbatches.noActiveBatches")}
                    </SelectItem>
                  )}
                </SelectContent>
              </Select>
            </div>
          )}

          {/* New batch: name + date */}
          {mode === "new" && <BatchIdentityFields {...{ batchName, setBatchName, batchDate, setBatchDate }} />}

          {/* Top-up: operation date */}
          {mode === "topup" && (
            <div className="space-y-2">
              <Label>{t("mixbatches.operationDate")}</Label>
              <Input
                type="date"
                aria-label={t("mixbatches.operationDate")}
                value={batchDate}
                onChange={(e) => setBatchDate(e.target.value)}
                data-testid="input-topup-date"
              />
              <p className="text-xs text-muted-foreground">{t("mixbatches.dateTopUpRecorded")}</p>
            </div>
          )}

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

          {mode === "new" && (
            <div className="space-y-2">
              <Label>{t("mixbatches.notesOptional")}</Label>
              <Textarea
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder={t("mixbatches.addAnyNotesAbout")}
                data-testid="input-notes"
              />
            </div>
          )}
          {renderButton()}
        </div>
      </DialogContent>
    </Dialog>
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

function BatchDialogHeader({ mode }: { mode: DialogMode }) {
  const { t } = useModuleTranslation(mixbatchesCatalog);
  return (
    <DialogHeader>
      <DialogTitle>{mode === "topup" ? t("mixbatches.addExistingBatch") : t("mixbatches.createMixBatch")}</DialogTitle>
      <DialogDescription>
        {mode === "topup" ? t("mixbatches.selectWhichBatchAdd") : t("mixbatches.combineSupplierRaw")}
      </DialogDescription>
    </DialogHeader>
  );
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
