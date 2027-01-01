// Extracted from ./SupplierStatement.tsx; built on FormDialog.
import type { Dispatch, SetStateAction } from "react";
import { z } from "zod";

import { FormDialog } from "@/components/form-dialog/FormDialog";
import { FormTextField } from "@/components/form-dialog/FormDialogFields";
import { requiredText } from "@/components/form-dialog/formSchemas";
import { useFormDialogForm } from "@/components/form-dialog/useFormDialogForm";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factorySuppliersCatalog } from "@/i18n/catalog/factory-suppliers";

const renameSchema = z.object({ name: requiredText() });

export function SupplierStatementRenameDialog({
  showRename,
  setShowRename,
  renameDraft,
  onRenameSupplier,
  statementSupplierId,
}: {
  showRename: boolean;
  setShowRename: Dispatch<SetStateAction<boolean>>;
  /** The supplier's current name, the field's starting value. */
  renameDraft: string;
  onRenameSupplier: ((id: number, newName: string) => void) | undefined;
  statementSupplierId: number;
}) {
  const { t } = useModuleTranslation(factorySuppliersCatalog);
  const form = useFormDialogForm(renameSchema, { name: "" });
  return (
    <FormDialog
      open={showRename}
      onOpenChange={setShowRename}
      form={form}
      title={t("factory-suppliers.renameSupplier2")}
      resetValues={() => ({ name: renameDraft })}
      onSubmit={(values) => {
        onRenameSupplier?.(statementSupplierId, values.name);
        setShowRename(false);
      }}
      contentClassName="max-w-sm"
      submit={{ testId: "button-confirm-rename" }}
    >
      <FormTextField
        control={form.control}
        name="name"
        label={t("factory-suppliers.supplierName")}
        testId="input-rename-supplier"
        inputProps={{ placeholder: t("factory-suppliers.newName") }}
      />
    </FormDialog>
  );
}
