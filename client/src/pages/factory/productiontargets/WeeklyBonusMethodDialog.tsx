import { z } from "zod";
import { type UseFormReturn } from "react-hook-form";
import {
  mondayOfProductionBonusWeek,
  parseTypedProductionBonusDate,
  parseWeeklyFlatBonusUsd,
  type ProductionBonusMethod,
} from "@shared/productionTargetBonusWeeklyMethod";
import { FormDialog } from "@/components/form-dialog/FormDialog";
import { FormNumberField, FormSelectField, FormTextField } from "@/components/form-dialog/FormDialogFields";
import { useFormDialogForm } from "@/components/form-dialog/useFormDialogForm";
import { Input } from "@/components/ui/input";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryProductionCatalog } from "@/i18n/catalog/factory-production";

const weeklyBonusMethodSchema = z.object({
  effectiveWeek: z.string(),
  method: z.enum(["per_extra_bale", "weekly_flat"]),
  flatBonusUsd: z.string(),
  note: z.string(),
});
export interface WeeklyBonusMethodValues {
  /** The week's date as typed; it is saved as that week's Monday. */
  effectiveWeek: string;
  method: ProductionBonusMethod;
  flatBonusUsd: string;
  note: string;
}

const mondayOfTypedDate = (typed: string) => mondayOfProductionBonusWeek(parseTypedProductionBonusDate(typed));

export function WeeklyBonusMethodDialog({
  open,
  onClose,
  startValues,
  onSave,
}: {
  open: boolean;
  onClose: () => void;
  startValues: () => WeeklyBonusMethodValues;
  /** Rejects when the server refuses, after telling the user why. */
  onSave: (values: WeeklyBonusMethodValues) => Promise<unknown>;
}) {
  const { t } = useModuleTranslation(factoryProductionCatalog);
  const form = useFormDialogForm<WeeklyBonusMethodValues>(weeklyBonusMethodSchema, startValues());
  const { effectiveWeek, method, flatBonusUsd } = form.watch();
  const amount = parseWeeklyFlatBonusUsd(flatBonusUsd);
  const canSave =
    mondayOfTypedDate(effectiveWeek) !== null &&
    (method === "per_extra_bale" || (amount !== null && Number(amount) > 0));
  return (
    <FormDialog
      open={open}
      onOpenChange={(next) => !next && onClose()}
      form={form}
      resetValues={startValues}
      confirmDiscard={false}
      onSubmit={onSave}
      submit={{
        disabled: !canSave,
        label: t("factory-production.saveWeekSetting"),
        pendingLabel: t("factory-production.saveWeekSetting"),
      }}
      otherErrors="caller"
      title={t("factory-production.weeklyProductionTargetsBonus")}
      description={t("factory-production.savedByMondaySunday")}
      cancel={{ label: t("factory-production.cancel") }}
    >
      <BonusWeekField form={form} />
      <FormSelectField
        control={form.control}
        name="method"
        label={t("factory-production.bonusCalculationMethod")}
        options={[
          { value: "per_extra_bale", label: t("factory-production.perExtraBaleExisting") },
          { value: "weekly_flat", label: t("factory-production.weeklyFlatBonusNew") },
        ]}
      />
      {method === "weekly_flat" && (
        <FormNumberField
          control={form.control}
          name="flatBonusUsd"
          label={t("factory-production.fixedBonusPerEligible")}
          inputProps={{
            "aria-label": t("factory-production.weeklyFlatBonusUsd"),
            min: "0.01",
            max: "100000",
            step: "0.01",
          }}
        />
      )}
      <p className="text-xs text-muted-foreground">{t("factory-production.exampleTarget56Produced")}</p>
      <FormTextField
        control={form.control}
        name="note"
        label={t("factory-production.changeNoteOptional")}
        inputProps={{ "aria-label": t("factory-production.weeklyBonusMethodNote"), maxLength: 500 }}
      />
    </FormDialog>
  );
}

/** One date, typed or picked; a readable date becomes its week's Monday on leaving the field. */
function BonusWeekField({ form }: { form: UseFormReturn<WeeklyBonusMethodValues> }) {
  const { t } = useModuleTranslation(factoryProductionCatalog);
  const effectiveWeek = form.watch("effectiveWeek");
  const setEffectiveWeek = (value: string) => form.setValue("effectiveWeek", value, { shouldDirty: true });
  return (
    <div className="space-y-1 text-sm">
      <label htmlFor="bonus-week-manual-date">{t("factory-production.weekBeginningMonday")}</label>
      <div className="flex items-center gap-2">
        <Input
          id="bonus-week-manual-date"
          aria-label={t("factory-production.typeBonusWeekDate")}
          type="text"
          inputMode="numeric"
          maxLength={10}
          placeholder={t("factory-production.yyyyMmDdOr")}
          value={effectiveWeek}
          onChange={(event) => setEffectiveWeek(event.target.value)}
          onBlur={() => {
            const monday = mondayOfTypedDate(effectiveWeek);
            if (monday) setEffectiveWeek(monday);
          }}
        />
        <Input
          aria-label={t("factory-production.chooseBonusWeekDate")}
          type="date"
          className="w-[155px] shrink-0"
          value={parseTypedProductionBonusDate(effectiveWeek) ?? ""}
          onChange={(event) => setEffectiveWeek(event.target.value)}
        />
      </div>
      <p className="text-xs text-muted-foreground">{t("factory-production.typeYyyyMmDd")}</p>
    </div>
  );
}
