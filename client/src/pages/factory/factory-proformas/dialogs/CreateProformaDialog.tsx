/**
 * CreateProformaDialog — extracted from FactoryProformas.tsx during the P1
 * god-file split, built on FormDialog (validated form, pending-safe submit,
 * discard prompt).
 */
import { z } from "zod";

import type { useFactoryProformasModel } from "../../factoryproformas/useFactoryProformasModel";
import { FormDialog } from "@/components/form-dialog/FormDialog";
import { FormTextField } from "@/components/form-dialog/FormDialogFields";
import { requiredText } from "@/components/form-dialog/formSchemas";
import { useFormDialogForm } from "@/components/form-dialog/useFormDialogForm";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factorySalesCatalog } from "@/i18n/catalog/factory-sales";

type FactoryProformasModel = ReturnType<typeof useFactoryProformasModel>;

const createSchema = z.object({ name: requiredText(), destination: requiredText() });

export function CreateProformaDialog({
  isCreateOpen,
  setIsCreateOpen,
  createProformaMutation,
  handleCreateProforma,
}: {
  isCreateOpen: FactoryProformasModel["isCreateOpen"];
  setIsCreateOpen: FactoryProformasModel["setIsCreateOpen"];
  createProformaMutation: FactoryProformasModel["createProformaMutation"];
  handleCreateProforma: FactoryProformasModel["handleCreateProforma"];
}) {
  const { t } = useModuleTranslation(factorySalesCatalog);
  const form = useFormDialogForm(createSchema, { name: "", destination: "" });
  return (
    <FormDialog
      open={isCreateOpen}
      onOpenChange={setIsCreateOpen}
      form={form}
      title={t("factory-sales.createNewProforma")}
      onSubmit={(values) => handleCreateProforma(values)}
      pending={createProformaMutation.isPending}
      submitLabel={t("factory-sales.createProforma")}
      otherErrors="caller"
      contentClassName="max-w-md"
      submitTestId="button-confirm-create"
      cancelTestId="button-cancel-create"
    >
      <FormTextField
        control={form.control}
        name="name"
        label={t("factory-sales.proformaName")}
        required
        testId="input-proforma-name"
        inputProps={{ placeholder: t("factory-sales.eGSummer2024") }}
      />
      <FormTextField
        control={form.control}
        name="destination"
        label={t("factory-sales.destination2")}
        required
        testId="input-proforma-destination"
        inputProps={{ placeholder: t("factory-sales.eGLShi"), list: "factory-proforma-destinations" }}
      />
      <datalist id="factory-proforma-destinations">
        <option value="L'SHI" />
        <option value="MALI" />
        <option value="KINSHASA" />
      </datalist>
    </FormDialog>
  );
}
