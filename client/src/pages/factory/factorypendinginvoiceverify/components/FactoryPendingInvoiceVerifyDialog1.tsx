import { z } from "zod";

import { FormDialog } from "@/components/form-dialog/FormDialog";
import { FormTextareaField } from "@/components/form-dialog/FormDialogFields";
import { optionalText } from "@/components/form-dialog/formSchemas";
import { useFormDialogForm } from "@/components/form-dialog/useFormDialogForm";
import type { useFactoryPendingInvoiceVerifyModel } from "../useFactoryPendingInvoiceVerifyModel";

type Model = ReturnType<typeof useFactoryPendingInvoiceVerifyModel>;

const approveSchema = z.object({ notes: optionalText() });

export function FactoryPendingInvoiceVerifyDialog1({ model }: { model: Model }) {
  const { showApproveDialog, setShowApproveDialog, verifyMutation } = model;
  const form = useFormDialogForm(approveSchema, { notes: "" });
  return (
    <FormDialog
      open={showApproveDialog}
      onOpenChange={setShowApproveDialog}
      form={form}
      title="Approve & Verify Order"
      description="This will mark the order as VERIFIED. You can add optional notes below."
      resetValues={{ notes: "" }}
      onSubmit={(values) => {
        verifyMutation.mutate({ approved: true, notes: values.notes || undefined });
        setShowApproveDialog(false);
      }}
      pending={verifyMutation.isPending}
      submitLabel="Confirm"
      contentClassName="max-w-md"
      otherErrors="caller"
      submitTestId="button-confirm-approve"
      cancelTestId="button-cancel-approve"
    >
      <FormTextareaField
        control={form.control}
        name="notes"
        label="Notes"
        testId="input-approve-notes"
        textareaProps={{ placeholder: "Optional notes..." }}
      />
    </FormDialog>
  );
}
