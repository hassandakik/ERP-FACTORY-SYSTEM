// Extracted from ./BatchDetail.tsx; built on FormDialog.
import type { Dispatch, SetStateAction } from "react";
import { z } from "zod";

import { FormDialog } from "@/components/form-dialog/FormDialog";
import { FormTextareaField, FormTextField } from "@/components/form-dialog/FormDialogFields";
import { optionalText } from "@/components/form-dialog/formSchemas";
import { useFormDialogForm } from "@/components/form-dialog/useFormDialogForm";
import type { useBatchDetailState } from "./useBatchDetailState";

// The name is optional: blank keeps the auto-generated batch code. Sent untrimmed, as before.
const editSchema = z.object({ name: z.string(), notes: optionalText() });

export function BatchDetailEditDialog({
  editOpen,
  setEditOpen,
  editName,
  batch,
  editNotes,
  editMutation,
}: {
  editOpen: boolean;
  setEditOpen: Dispatch<SetStateAction<boolean>>;
  editName: string;
  batch: NonNullable<ReturnType<typeof useBatchDetailState>["batch"]>;
  editNotes: string;
  editMutation: ReturnType<typeof useBatchDetailState>["editMutation"];
}) {
  const form = useFormDialogForm(editSchema, { name: "", notes: "" });
  return (
    <FormDialog
      open={editOpen}
      onOpenChange={setEditOpen}
      form={form}
      title="Edit Batch"
      description="Update the name or notes for this batch. Sources and weights cannot be changed after creation."
      resetValues={() => ({ name: editName, notes: editNotes })}
      onSubmit={(values) => editMutation.mutateAsync(values)}
      pending={editMutation.isPending}
      pendingLabel="Saving..."
      otherErrors="caller"
      contentClassName="max-w-md"
      submitTestId="button-save-edit"
      cancelTestId="button-cancel-edit"
    >
      <FormTextField
        control={form.control}
        name="name"
        label="Batch Name"
        testId="input-edit-batch-name"
        description="Leave blank to use the auto-generated batch code."
        inputProps={{ placeholder: batch.batchCode }}
      />
      <FormTextareaField
        control={form.control}
        name="notes"
        label="Notes"
        testId="input-edit-batch-notes"
        textareaProps={{ placeholder: "Optional notes...", rows: 3 }}
      />
    </FormDialog>
  );
}
