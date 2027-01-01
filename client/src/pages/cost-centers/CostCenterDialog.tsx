import { FormDialog } from "@/components/form-dialog/FormDialog";
import { FormSelectField, FormTextareaField, FormTextField } from "@/components/form-dialog/FormDialogFields";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { costCentersCatalog } from "@/i18n/catalog/cost-centers";
import type { useCostCentersState } from "./useCostCentersState";

type State = ReturnType<typeof useCostCentersState>;

/** Creates a cost center, or edits the one named by editingId. */
export function CostCenterDialog({
  form,
  open,
  onOpenChange,
  editingId,
  centers,
  save,
}: Pick<State, "form" | "editingId" | "centers" | "save"> & { open: boolean; onOpenChange: (open: boolean) => void }) {
  const { t } = useModuleTranslation(costCentersCatalog);
  const [code, name] = form.watch(["code", "name"]);
  const parents = centers
    .filter((center) => center.active && center.id !== editingId)
    .map((center) => ({ value: String(center.id), label: [center.code, center.name].join(" — ") }));
  return (
    <FormDialog
      open={open}
      onOpenChange={onOpenChange}
      form={form}
      resetValues={() => form.getValues()}
      onSubmit={(details) => save.mutateAsync(details)}
      title={editingId ? t("cost-centers.editCostCenter") : t("cost-centers.newCostCenter")}
      contentClassName="sm:max-w-lg max-h-[90vh] overflow-y-auto"
      submit={{
        label: t("cost-centers.saveCostCenter"),
        pendingLabel: t("cost-centers.saving"),
        disabled: !code.trim() || !name.trim(),
      }}
      cancel={{ label: t("cost-centers.cancel") }}
      pending={save.isPending}
      otherErrors="caller"
    >
      <FormTextField
        control={form.control}
        name="code"
        label={t("cost-centers.code")}
        inputProps={{ maxLength: 50, placeholder: t("cost-centers.eGWh01") }}
      />
      <FormTextField
        control={form.control}
        name="name"
        label={t("cost-centers.name")}
        inputProps={{ maxLength: 180, placeholder: t("cost-centers.warehouseOperations") }}
      />
      <FormSelectField
        control={form.control}
        name="parentId"
        label={t("cost-centers.parentCostCenter")}
        placeholder={t("cost-centers.noParent")}
        options={[{ value: "root", label: t("cost-centers.noneTopLevel") }, ...parents]}
      />
      <FormTextareaField
        control={form.control}
        name="description"
        label={t("cost-centers.descriptionOptional")}
        textareaProps={{ maxLength: 2000 }}
      />
    </FormDialog>
  );
}
