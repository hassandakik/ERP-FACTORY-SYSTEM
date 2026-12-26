/**
 * EditPriceLineDialog — extracted from FactoryProformas.tsx during the Phase 4 split,
 * built on FormDialog (validated form, pending-safe submit, discard prompt).
 */
import { z } from "zod";

import type { useFactoryProformasModel } from "../../factoryproformas/useFactoryProformasModel";
import { FormDialog } from "@/components/form-dialog/FormDialog";
import { FormNumberField, FormTextField } from "@/components/form-dialog/FormDialogFields";
import { numberText, optionalText } from "@/components/form-dialog/formSchemas";
import { useFormDialogForm } from "@/components/form-dialog/useFormDialogForm";
import { FormGrid } from "@/components/ui/form";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factorySalesCatalog } from "@/i18n/catalog/factory-sales";

type FactoryProformasModel = ReturnType<typeof useFactoryProformasModel>;

const editLineSchema = z.object({
  productName: optionalText(),
  quantity: numberText({ nonNegative: true }),
  pricePerBale: numberText({ nonNegative: true }),
  weightPerBaleKg: numberText({ optional: true, nonNegative: true }),
});

interface EditPriceLineDialogProps {
  editLineMutation: FactoryProformasModel["editLineMutation"];
  editLineValues: FactoryProformasModel["editLineValues"];
  editingLine: FactoryProformasModel["editingLine"];
  handleEditLine: FactoryProformasModel["handleEditLine"];
  setEditingLine: FactoryProformasModel["setEditingLine"];
}

export function EditPriceLineDialog({
  editLineMutation,
  editLineValues,
  editingLine,
  handleEditLine,
  setEditingLine,
}: EditPriceLineDialogProps) {
  const { t } = useModuleTranslation(factorySalesCatalog);
  const form = useFormDialogForm(editLineSchema, {
    productName: "",
    quantity: "",
    pricePerBale: "",
    weightPerBaleKg: "",
  });
  return (
    <FormDialog
      open={!!editingLine}
      onOpenChange={(open) => {
        if (!open) setEditingLine(null);
      }}
      form={form}
      title={t("factory-sales.editPriceLine")}
      resetValues={() => ({
        productName: editLineValues.productName ?? "",
        quantity: String(editLineValues.quantity ?? ""),
        pricePerBale: String(editLineValues.pricePerBale ?? ""),
        weightPerBaleKg: String(editLineValues.weightPerBaleKg ?? ""),
      })}
      onSubmit={(values) => handleEditLine(values)}
      pending={editLineMutation.isPending}
      otherErrors="caller"
      contentClassName="max-w-md"
      submitTestId="button-confirm-edit-line"
      cancelTestId="button-cancel-edit-line"
    >
      <div className="bg-muted p-3 rounded-md">
        <p className="text-sm font-semibold">{editingLine?.articleCode}</p>
        <p className="text-xs text-muted-foreground">{editingLine?.productName}</p>
      </div>
      <FormTextField
        control={form.control}
        name="productName"
        label={t("factory-sales.productName")}
        testId="input-edit-line-product-name"
      />
      <FormGrid minColumnWidth="8rem">
        <FormNumberField
          control={form.control}
          name="quantity"
          label={t("factory-sales.quantity")}
          required
          testId="input-edit-line-quantity"
          inputProps={{ step: "1", min: "0" }}
        />
        <FormNumberField
          control={form.control}
          name="pricePerBale"
          label={t("factory-sales.pricePerBale")}
          required
          testId="input-edit-line-price"
          inputProps={{ step: "0.01", min: "0" }}
        />
        <FormNumberField
          control={form.control}
          name="weightPerBaleKg"
          label={t("factory-sales.kgBale2")}
          testId="input-edit-line-weight"
          inputProps={{ step: "0.01", min: "0", placeholder: "e.g. 97" }}
        />
      </FormGrid>
    </FormDialog>
  );
}
