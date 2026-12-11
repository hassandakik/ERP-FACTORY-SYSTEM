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
  const form = useFormDialogForm(createSchema, { name: "", destination: "" });
  return (
    <FormDialog
      open={isCreateOpen}
      onOpenChange={setIsCreateOpen}
      form={form}
      title="Create New Proforma"
      onSubmit={(values) => handleCreateProforma(values)}
      pending={createProformaMutation.isPending}
      submitLabel="Create Proforma"
      otherErrors="caller"
      contentClassName="max-w-md"
      submitTestId="button-confirm-create"
      cancelTestId="button-cancel-create"
    >
      <FormTextField
        control={form.control}
        name="name"
        label="Proforma Name"
        required
        testId="input-proforma-name"
        inputProps={{ placeholder: "e.g. Summer 2024 Pricing" }}
      />
      <FormTextField
        control={form.control}
        name="destination"
        label="Destination"
        required
        testId="input-proforma-destination"
        inputProps={{ placeholder: "e.g. L'SHI, MALI, KINSHASA", list: "factory-proforma-destinations" }}
      />
      <datalist id="factory-proforma-destinations">
        <option value="L'SHI" />
        <option value="MALI" />
        <option value="KINSHASA" />
      </datalist>
    </FormDialog>
  );
}
