// Editor state and dialog for adding a new Production Bonus category-rate version.
import { useState } from "react";
import { useMutation } from "@tanstack/react-query";
import type { UseFormReturn } from "react-hook-form";
import { z } from "zod";
import { FormDialog } from "@/components/form-dialog/FormDialog";
import { FormCheckboxField, FormNumberField, FormTextField } from "@/components/form-dialog/FormDialogFields";
import { FORM_MESSAGES, requiredChoice } from "@/components/form-dialog/formSchemas";
import { useFormDialogForm } from "@/components/form-dialog/useFormDialogForm";
import { FormControl, FormField, FormItem, FormLabel, FormMessage } from "@/components/ui/form";
import { Select, SelectTrigger, SelectContent, SelectValue, SelectItem } from "@/components/ui/select";
import { useToast } from "@/hooks/use-toast";
import type { useExistingRecordChangeAccess } from "@/hooks/useExistingRecordChangeAccess";
import { bonusText } from "@/i18n/factoryProductionBonusCheckoutTranslations";
import { API } from "@/lib/api/endpoints";
import { queryClient } from "@/lib/queryClient";
import { localDateStr } from "../factoryProductionTargetsModel";
import { isBonusCategoryDate, parseBonusCategoryRate } from "@shared/productionTargetBonusCategoryRates";
import {
  categoryRatesApi as api,
  categoryRatesEndpoint as endpoint,
  type CategoryRate,
  type CategoryResponse,
} from "./productionBonusCategoryRatesApi";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryProductionCatalog } from "@/i18n/catalog/factory-production";
import { saveErrorToast } from "@/lib/saveErrorToast";

type Language = Parameters<typeof bonusText>[1];

const categoryRateSchema = z
  .object({
    category: requiredChoice(),
    rate: z.string(),
    enabled: z.boolean(),
    note: z.string(),
  })
  .superRefine((values, ctx) => {
    const validRate = parseBonusCategoryRate(values.rate);
    if (validRate === null) ctx.addIssue({ code: "custom", path: ["rate"], message: FORM_MESSAGES.number });
    else if (values.enabled && Number(validRate) <= 0)
      ctx.addIssue({ code: "custom", path: ["rate"], message: FORM_MESSAGES.positive });
  });

export type CategoryRateValues = z.infer<typeof categoryRateSchema>;

const emptyValues: CategoryRateValues = { category: "", rate: "", enabled: true, note: "" };

export function useCategoryRateEditor({
  recordChanges,
  language,
}: {
  recordChanges: ReturnType<typeof useExistingRecordChangeAccess>;
  language: Language;
}) {
  const { t } = useModuleTranslation(factoryProductionCatalog);
  const { toast } = useToast();
  const [editing, setEditing] = useState(false);
  const [initialValues, setInitialValues] = useState<CategoryRateValues>(emptyValues);
  const [effectiveFrom, setEffectiveFrom] = useState(() => localDateStr(new Date()));
  const [requestKey, setRequestKey] = useState("");
  function openEditor(label = "", current: CategoryRate | null = null) {
    setInitialValues({
      category: label,
      rate: current?.ratePerExtraBale ?? "",
      enabled: current?.enabled ?? true,
      note: "",
    });
    setEffectiveFrom(localDateStr(new Date()));
    setRequestKey(crypto.randomUUID());
    setEditing(true);
  }
  const save = useMutation({
    mutationFn: ({ category, rate, enabled, note }: CategoryRateValues) => {
      if (!recordChanges.allowed) throw new Error(recordChanges.reason ?? "");
      return api("POST", endpoint, {
        category,
        effectiveFrom,
        enabled,
        ratePerExtraBale: rate,
        note,
        requestKey,
      });
    },
    onSuccess: () => {
      setEditing(false);
      toast({
        title: t("factory-production.categoryRateSaved"),
        description: bonusText("categorySavedToast", language),
      });
      void queryClient.invalidateQueries({ queryKey: [endpoint] });
      void queryClient.invalidateQueries({ queryKey: [API.factory.productionTargetBonusCategoryPreview.path] });
      void queryClient.invalidateQueries({ queryKey: [API.factory.productionTargetBonusCheckout.path] });
    },
    onError: saveErrorToast(toast, { title: t("factory-production.categoryRateNotSaved") }),
  });
  return { editing, setEditing, initialValues, effectiveFrom, openEditor, save };
}

export function CategoryRateEditorDialog({
  editor,
  data,
  language,
}: {
  editor: ReturnType<typeof useCategoryRateEditor>;
  data: CategoryResponse | undefined;
  language: Language;
}) {
  const { t } = useModuleTranslation(factoryProductionCatalog);
  const { editing, setEditing, initialValues, effectiveFrom, save } = editor;
  const form = useFormDialogForm(categoryRateSchema, emptyValues);
  const category = form.watch("category");
  const knownCategory = Boolean(data?.categories.some((item) => item.categoryLabel === category));
  return (
    <FormDialog
      open={editing}
      onOpenChange={(open) => {
        if (!open) setEditing(false);
      }}
      form={form}
      title={t("factory-production.categoryBonusRate")}
      description={bonusText("categoryEditHelp", language)}
      resetValues={initialValues}
      onSubmit={(values) => save.mutateAsync(values)}
      pending={save.isPending}
      submitDisabled={!knownCategory || !isBonusCategoryDate(effectiveFrom)}
      submitLabel={t("factory-production.saveRate")}
      otherErrors="caller"
    >
      <CategorySelectField form={form} data={data} />
      <FormNumberField
        control={form.control}
        name="rate"
        label={t("factory-production.amountPerExtraBale")}
        inputProps={{
          "aria-label": t("factory-production.categoryRateUsdPer"),
          min: "0",
          max: "10000",
          step: "0.0001",
        }}
      />
      <FormCheckboxField control={form.control} name="enabled" label={t("factory-production.enabled")} />
      <FormTextField
        control={form.control}
        name="note"
        label={t("factory-production.reasonNoteOptional")}
        inputProps={{ "aria-label": t("factory-production.categoryRateNote"), maxLength: 500 }}
      />
    </FormDialog>
  );
}

function CategorySelectField({
  form,
  data,
}: {
  form: UseFormReturn<CategoryRateValues>;
  data: CategoryResponse | undefined;
}) {
  const { t } = useModuleTranslation(factoryProductionCatalog);
  return (
    <FormField
      control={form.control}
      name="category"
      render={({ field }) => (
        <FormItem>
          <FormLabel>{t("factory-production.category")}</FormLabel>
          <Select value={field.value} onValueChange={field.onChange}>
            <FormControl>
              <SelectTrigger
                ref={field.ref}
                onBlur={field.onBlur}
                aria-label={t("factory-production.productionTargetsCategory")}
              >
                <SelectValue placeholder={t("factory-production.chooseAProductionTargets")} />
              </SelectTrigger>
            </FormControl>
            <SelectContent>
              {(data?.categories ?? []).map((item) => (
                <SelectItem key={item.categoryKey} value={item.categoryLabel}>
                  {item.categoryLabel}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <FormMessage data-i18n-ui="" />
        </FormItem>
      )}
    />
  );
}
