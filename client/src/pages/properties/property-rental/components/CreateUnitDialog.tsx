import type { UseFormReturn } from "react-hook-form";
import { useSaveAction } from "@/hooks/use-save-action";
/**
 * CreateUnitDialog — extracted sub-component, built on FormDialog.
 *
 * Extracted from PropertyRentalPage.tsx during the Phase 4 god-file split.
 */
import { z } from "zod";

import { apiRequest } from "@/lib/queryClient";
import { FormDialog } from "@/components/form-dialog/FormDialog";
import { FormTextField, FormTextareaField } from "@/components/form-dialog/FormDialogFields";
import { optionalText, requiredText } from "@/components/form-dialog/formSchemas";
import { useFormDialogForm } from "@/components/form-dialog/useFormDialogForm";
import { useApiBase } from "../shared";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { propertyRentalCatalog } from "@/i18n/catalog/property-rental";

const unitSchema = z.object({
  unitNumber: requiredText(),
  locationGroup: requiredText(),
  size: optionalText(),
  dimensions: optionalText(),
  notes: optionalText(),
});
type UnitValues = z.infer<typeof unitSchema>;

/** Size and rent of the unit. */
function UnitSizeFields({ form, testIdPrefix }: { form: UseFormReturn<UnitValues>; testIdPrefix: string }) {
  const { t } = useModuleTranslation(propertyRentalCatalog);
  return (
    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
      <FormTextField
        control={form.control}
        name="size"
        label={t("property-rental.size")}
        testId={`input-${testIdPrefix}-size`}
        inputProps={{ placeholder: "420 m²" }}
      />
      <FormTextField
        control={form.control}
        name="dimensions"
        label={t("property-rental.dimensions")}
        testId={`input-${testIdPrefix}-dim`}
        inputProps={{ placeholder: "35 X 12" }}
      />
    </div>
  );
}

export function CreateUnitDialog({
  unitType,
  onClose,
  testIdPrefix,
}: {
  unitType: "WAREHOUSE" | "SHOP";
  onClose: () => void;
  testIdPrefix: string;
}) {
  const { t } = useModuleTranslation(propertyRentalCatalog);
  const apiBase = useApiBase();
  const form = useFormDialogForm(unitSchema, {
    unitNumber: "",
    locationGroup: "",
    size: "",
    dimensions: "",
    notes: "",
  });

  const create = useSaveAction({
    mutationFn: (values: UnitValues) => apiRequest("POST", apiBase + "/units", { ...values, unitType }),
    invalidate: [[apiBase + "/units"]],
    success: t("property-rental.unitCreated"),
    onSaved: () => {
      onClose();
    },
    errorTitle: t("property-rental.saveFailed"),
  });

  return (
    <FormDialog
      open
      onOpenChange={(open) => !open && onClose()}
      form={form}
      title={t("property-rental.addNew", {
        value: String(unitType === "WAREHOUSE" ? t("property-rental.warehouse") : t("property-rental.shop")),
      })}
      onSubmit={(values) => create.mutateAsync(values)}
      pending={create.isPending}
      submitLabel={t("property-rental.create")}
      otherErrors="caller"
      contentTestId={`dialog-${testIdPrefix}-create`}
      submitTestId={`button-${testIdPrefix}-create-submit`}
      bodyClassName="gap-3"
    >
      <FormTextField
        control={form.control}
        name="unitNumber"
        label={t("property-rental.unit3")}
        required
        testId={`input-${testIdPrefix}-unit-number`}
        inputProps={{ placeholder: t("property-rental.eGKolweziA1") }}
      />
      <FormTextField
        control={form.control}
        name="locationGroup"
        label={t("property-rental.locationGroup")}
        required
        transform={(value) => value.toUpperCase()}
        testId={`input-${testIdPrefix}-location`}
        inputProps={{ placeholder: t("property-rental.eGKolweziLshi") }}
      />
      <UnitSizeFields form={form} testIdPrefix={testIdPrefix} />
      <FormTextareaField
        control={form.control}
        name="notes"
        label={t("property-rental.notes")}
        testId={`input-${testIdPrefix}-notes`}
        textareaProps={{ rows: 2 }}
      />
    </FormDialog>
  );
}
