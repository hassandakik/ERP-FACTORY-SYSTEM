// Extracted from ./PropertyRentalPage.tsx; built on FormDialog.
import type { Dispatch, SetStateAction } from "react";
import type { UseMutationResult } from "@tanstack/react-query";
import { z } from "zod";

import type { ClientErrorLike } from "@/lib/clientError";
import { FormDialog } from "@/components/form-dialog/FormDialog";
import { FormTextField } from "@/components/form-dialog/FormDialogFields";
import { requiredText } from "@/components/form-dialog/formSchemas";
import { useFormDialogForm } from "@/components/form-dialog/useFormDialogForm";

const groupSchema = z.object({ name: requiredText() });

export function RenameLocationGroupDialog({
  renameLocationGroup,
  setRenameGroup,
  testIdPrefix,
  renameGroup,
}: {
  renameLocationGroup: UseMutationResult<Response, ClientErrorLike, { unitId: number; locationGroup: string }, unknown>;
  setRenameGroup: Dispatch<SetStateAction<{ name: string; unitId: number; count: number } | null>>;
  testIdPrefix: string;
  renameGroup: { name: string; unitId: number; count: number };
}) {
  const form = useFormDialogForm(groupSchema, { name: renameGroup.name });
  const name = form.watch("name");
  return (
    <FormDialog
      open
      onOpenChange={(open) => !open && setRenameGroup(null)}
      form={form}
      title="Rename location group"
      resetValues={{ name: renameGroup.name }}
      onSubmit={async (values) => {
        await renameLocationGroup.mutateAsync({ unitId: renameGroup.unitId, locationGroup: values.name });
      }}
      pending={renameLocationGroup.isPending}
      submitDisabled={name.trim().toUpperCase() === renameGroup.name.toUpperCase()}
      submitLabel={`Rename ${renameGroup.count} units`}
      otherErrors="caller"
      contentTestId={`dialog-${testIdPrefix}-rename-group`}
      submitTestId={`button-${testIdPrefix}-save-group`}
    >
      <FormTextField
        control={form.control}
        name="name"
        label="Group name"
        testId={`input-${testIdPrefix}-rename-group`}
        description="Renames this location for all its warehouses or shops in this company. Contracts, payments, and accounting records are unchanged."
        inputProps={{ maxLength: 120 }}
      />
    </FormDialog>
  );
}
