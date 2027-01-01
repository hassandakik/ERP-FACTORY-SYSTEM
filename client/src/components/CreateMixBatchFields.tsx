import { useFormDialogValue } from "@/components/form-dialog/useFormDialogForm";
import { formatNumber } from "@/lib/format";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { MIX_BATCH_TARGET_OPTIONS } from "@/pages/factory/production-raw-stock/mixBatchCategoryTargets";
import { useCreateMixBatchDialogState } from "./useCreateMixBatchDialogState";
import { ViewUsd } from "@/components/ViewUsd";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { mixbatchesCatalog } from "@/i18n/catalog/mixbatches";

/** The production target the chosen weight falls in. */
export function ProductionTargetTier({
  automaticTargetTons,
  mode,
  tierText,
  totalWeight,
}: Pick<ReturnType<typeof useCreateMixBatchDialogState>, "automaticTargetTons" | "mode" | "tierText" | "totalWeight">) {
  const { t } = useModuleTranslation(mixbatchesCatalog);
  if (mode !== "new") return null;
  return (
    <div className="space-y-2" data-testid="mix-batch-production-target-selector">
      <div className="flex flex-wrap items-center gap-2">
        <Label>{tierText("productionTarget")}</Label>
        <span role="status" className="text-xs text-muted-foreground" data-testid="mix-batch-production-target-status">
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
  );
}

/** Which running batch the materials are added to. */
export function TopUpBatchPicker({
  activeBatchesForTopup,
  mode,
  setTargetBatchId,
  targetBatchId,
}: Pick<
  ReturnType<typeof useCreateMixBatchDialogState>,
  "activeBatchesForTopup" | "mode" | "setTargetBatchId" | "targetBatchId"
>) {
  const { t, tNode } = useModuleTranslation(mixbatchesCatalog);
  if (mode !== "topup") return null;
  return (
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
  );
}

/** The day the top-up is recorded on. */
export function TopUpDateField({
  batchDate,
  mode,
  setBatchDate,
}: Pick<ReturnType<typeof useCreateMixBatchDialogState>, "batchDate" | "mode" | "setBatchDate">) {
  const { t } = useModuleTranslation(mixbatchesCatalog);
  if (mode !== "topup") return null;
  return (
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
  );
}

/** Notes kept with a new batch. */
export function BatchNotesField({
  mode,
  form,
}: Pick<ReturnType<typeof useCreateMixBatchDialogState>, "mode" | "form">) {
  const { t } = useModuleTranslation(mixbatchesCatalog);
  const [notes, setNotes] = useFormDialogValue(form, "notes");
  if (mode !== "new") return null;
  return (
    <div className="space-y-2">
      <Label>{t("mixbatches.notesOptional")}</Label>
      <Textarea
        value={notes}
        onChange={(e) => setNotes(e.target.value)}
        placeholder={t("mixbatches.addAnyNotesAbout")}
        data-testid="input-notes"
      />
    </div>
  );
}
