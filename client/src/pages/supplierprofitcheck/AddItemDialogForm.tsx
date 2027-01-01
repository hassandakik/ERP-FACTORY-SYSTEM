// Extracted from ./SupplierProfitCheckDialogs.tsx
import type { UseFormReturn } from "react-hook-form";
import { Plus } from "lucide-react";
import { z } from "zod";
import { FormDialog } from "@/components/form-dialog/FormDialog";
import { FormNumberField, FormSelectField, FormTextField } from "@/components/form-dialog/FormDialogFields";
import { numberText, requiredText } from "@/components/form-dialog/formSchemas";
import { useFormDialogForm } from "@/components/form-dialog/useFormDialogForm";
import type { useSupplierProfitCheckModel } from "./useSupplierProfitCheckModel";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { supplierprofitcheckCatalog } from "@/i18n/catalog/supplierprofitcheck";

export type ProfitModel = ReturnType<typeof useSupplierProfitCheckModel>;

export function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="space-y-1">
      <label className="text-xs font-medium text-muted-foreground">{label}</label>
      {children}
    </div>
  );
}

const addItemSchema = z.object({
  code: requiredText(),
  name: requiredText(),
  groupId: z.string(),
  dubaiPrice: numberText({ optional: true }),
  avgSell: numberText({ optional: true }),
});
const EMPTY_ITEM = { code: "", name: "", groupId: "", dubaiPrice: "", avgSell: "" };

/** Code of the new item. */
function ItemCodeField({ form }: { form: UseFormReturn<typeof EMPTY_ITEM> }) {
  const { t } = useModuleTranslation(supplierprofitcheckCatalog);
  return (
    <FormTextField
      control={form.control}
      name="code"
      label={t("supplierprofitcheck.code")}
      required
      transform={(value) => value.toUpperCase()}
      testId="input-new-item-code"
      inputProps={{ placeholder: t("supplierprofitcheck.eGItem001"), className: "font-mono" }}
    />
  );
}

export function AddItemDialogForm({ model }: { model: ProfitModel }) {
  const { t } = useModuleTranslation(supplierprofitcheckCatalog);
  const form = useFormDialogForm(addItemSchema, EMPTY_ITEM);
  return (
    <FormDialog
      open={model.showAddItemDialog}
      onOpenChange={model.setShowAddItemDialog}
      form={form}
      title={
        <span className="flex items-center gap-2">
          <Plus className="w-5 h-5" /> {t("supplierprofitcheck.addItemToStock")}
        </span>
      }
      description={t("supplierprofitcheck.createANewStock")}
      resetValues={EMPTY_ITEM}
      confirmDiscard={false}
      onSubmit={(values) =>
        model.addItemMutation.mutate({
          code: values.code,
          name: values.name,
          supplierId: Number(model.supplierId),
          stockGroupId: values.groupId && values.groupId !== "none" ? Number(values.groupId) : undefined,
          dubaiPrice: values.dubaiPrice ? Number(values.dubaiPrice) : undefined,
          avgSellPrice: values.avgSell ? Number(values.avgSell) : undefined,
        })
      }
      pending={model.addItemMutation.isPending}
      submit={{
        label: t("supplierprofitcheck.addItem"),
        pendingLabel: t("supplierprofitcheck.adding"),
        testId: "button-confirm-add-item",
      }}
      otherErrors="caller"
    >
      <div className="grid grid-cols-1 min-[480px]:grid-cols-2 gap-3">
        <ItemCodeField form={form} />
        <FormTextField
          control={form.control}
          name="name"
          label={t("supplierprofitcheck.name")}
          required
          testId="input-new-item-name"
          inputProps={{ placeholder: t("supplierprofitcheck.itemName") }}
        />
      </div>
      <FormSelectField
        control={form.control}
        name="groupId"
        label={t("supplierprofitcheck.stockGroup")}
        testId="select-new-item-group"
        placeholder={t("supplierprofitcheck.noGroupOptional")}
        options={[
          { value: "none", label: t("supplierprofitcheck.noGroup") },
          ...model.stockGroups.map((group) => ({ value: String(group.id), label: group.name })),
        ]}
      />
      <div className="grid grid-cols-2 gap-3">
        <FormNumberField
          control={form.control}
          name="dubaiPrice"
          label={t("supplierprofitcheck.dubaiPriceOptional")}
          testId="input-new-item-dubai-price"
          inputProps={{ min: "0", step: "0.01", placeholder: "0.00", className: "font-mono" }}
        />
        <FormNumberField
          control={form.control}
          name="avgSell"
          label={t("supplierprofitcheck.avgSellPriceOptional")}
          testId="input-new-item-avg-sell"
          inputProps={{ min: "0", step: "0.01", placeholder: "0.00", className: "font-mono" }}
        />
      </div>
    </FormDialog>
  );
}
