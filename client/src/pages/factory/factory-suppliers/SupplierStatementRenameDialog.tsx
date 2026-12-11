// Extracted from ./SupplierStatement.tsx; built on FormDialog.
import type { Dispatch, SetStateAction } from "react";
import { z } from "zod";

import { FormDialog } from "@/components/form-dialog/FormDialog";
import { FormTextField } from "@/components/form-dialog/FormDialogFields";
import { requiredText } from "@/components/form-dialog/formSchemas";
import { useFormDialogForm } from "@/components/form-dialog/useFormDialogForm";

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
  const form = useFormDialogForm(renameSchema, { name: "" });
  return (
    <FormDialog
      open={showRename}
      onOpenChange={setShowRename}
      form={form}
      title="Rename Supplier"
      resetValues={() => ({ name: renameDraft })}
      onSubmit={(values) => {
        onRenameSupplier?.(statementSupplierId, values.name);
        setShowRename(false);
      }}
      contentClassName="max-w-sm"
      submitTestId="button-confirm-rename"
    >
      <FormTextField
        control={form.control}
        name="name"
        label="Supplier name"
        testId="input-rename-supplier"
        inputProps={{ placeholder: "New name" }}
      />
    </FormDialog>
  );
}
