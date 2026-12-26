/**
 * RenameProformaDialog — extracted from FactoryProformas.tsx during the Phase 4 split,
 * built on FormDialog (validated form, pending-safe submit, discard prompt).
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

const renameSchema = z.object({ name: requiredText() });

export function RenameProformaDialog({
  renameProformaMutation,
  renamingProforma,
  setRenamingProforma,
}: {
  renameProformaMutation: FactoryProformasModel["renameProformaMutation"];
  renamingProforma: FactoryProformasModel["renamingProforma"];
  setRenamingProforma: FactoryProformasModel["setRenamingProforma"];
}) {
  const { t } = useModuleTranslation(factorySalesCatalog);
  const form = useFormDialogForm(renameSchema, { name: "" });
  const name = form.watch("name");
  return (
    <FormDialog
      open={!!renamingProforma}
      onOpenChange={(open) => {
        if (!open) setRenamingProforma(null);
      }}
      form={form}
      title={t("factory-sales.renameProforma")}
      resetValues={{ name: renamingProforma?.name ?? "" }}
      onSubmit={async (values) => {
        if (!renamingProforma) return;
        await renameProformaMutation.mutateAsync({ id: renamingProforma.id, name: values.name });
      }}
      pending={renameProformaMutation.isPending}
      submitDisabled={name.trim() === renamingProforma?.name}
      otherErrors="caller"
      contentClassName="max-w-md"
      submitTestId="button-submit-rename"
      cancelTestId="button-cancel-rename"
    >
      <FormTextField
        control={form.control}
        name="name"
        label={t("factory-sales.newName")}
        required
        testId="input-rename-proforma"
        inputProps={{ placeholder: t("factory-sales.eGSummer2024") }}
      />
    </FormDialog>
  );
}
