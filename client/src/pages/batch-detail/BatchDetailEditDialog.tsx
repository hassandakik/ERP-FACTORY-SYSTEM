// Extracted from ./BatchDetail.tsx; built on FormDialog.
import type { Dispatch, SetStateAction } from "react";
import { z } from "zod";

import { FormDialog } from "@/components/form-dialog/FormDialog";
import { FormTextareaField, FormTextField } from "@/components/form-dialog/FormDialogFields";
import { optionalText } from "@/components/form-dialog/formSchemas";
import { useFormDialogForm } from "@/components/form-dialog/useFormDialogForm";
import type { useBatchDetailState } from "./useBatchDetailState";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { batchDetailCatalog } from "@/i18n/catalog/batch-detail";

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
  const { t } = useModuleTranslation(batchDetailCatalog);
  const form = useFormDialogForm(editSchema, { name: "", notes: "" });
  return (
    <FormDialog
      open={editOpen}
      onOpenChange={setEditOpen}
      form={form}
      title={t("batch-detail.editBatch")}
      description={t("batch-detail.updateNameNotesBatch")}
      resetValues={() => ({ name: editName, notes: editNotes })}
      onSubmit={(values) => editMutation.mutateAsync(values)}
      pending={editMutation.isPending}
      submit={{ pendingLabel: t("batch-detail.saving"), testId: "button-save-edit" }}
      otherErrors="caller"
      contentClassName="max-w-md"
      cancel={{ testId: "button-cancel-edit" }}
    >
      <FormTextField
        control={form.control}
        name="name"
        label={t("batch-detail.batchName")}
        testId="input-edit-batch-name"
        description={t("batch-detail.leaveBlankUseAuto")}
        inputProps={{ placeholder: batch.batchCode }}
      />
      <FormTextareaField
        control={form.control}
        name="notes"
        label={t("batch-detail.notes")}
        testId="input-edit-batch-notes"
        textareaProps={{ placeholder: t("batch-detail.optionalNotes"), rows: 3 }}
      />
    </FormDialog>
  );
}
