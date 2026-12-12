// Extracted from ./IntercompanyRequests.tsx; built on FormDialog.
import type { Dispatch, SetStateAction } from "react";
import type { UseMutationResult } from "@tanstack/react-query";
import { z } from "zod";

import type { ClientErrorLike } from "@/lib/clientError";
import { FormDialog } from "@/components/form-dialog/FormDialog";
import { FormTextareaField } from "@/components/form-dialog/FormDialogFields";
import { optionalText } from "@/components/form-dialog/formSchemas";
import { useFormDialogForm } from "@/components/form-dialog/useFormDialogForm";
import { type ICRequest } from "./IntercompanyRequestActions";

const dismissSchema = z.object({ note: optionalText() });

export function IntercompanyRequestDismissDialog({
  dismissDialogRequest,
  setDismissDialogRequest,
  handleDismiss,
  dismissMutation,
}: {
  dismissDialogRequest: ICRequest | null;
  setDismissDialogRequest: Dispatch<SetStateAction<ICRequest | null>>;
  handleDismiss: (note: string) => Promise<void>;
  dismissMutation: UseMutationResult<Response, ClientErrorLike, { id: number; note: string }, unknown>;
}) {
  const form = useFormDialogForm(dismissSchema, { note: "" });
  return (
    <FormDialog
      open={!!dismissDialogRequest}
      onOpenChange={(open) => {
        if (!open) setDismissDialogRequest(null);
      }}
      form={form}
      title="Dismiss Request"
      description="This will mark the request as dismissed without posting a mirror voucher."
      onSubmit={(values) => handleDismiss(values.note)}
      pending={dismissMutation.isPending}
      pendingLabel="Dismissing…"
      submitVariant="destructive"
      submitLabel="Dismiss"
      otherErrors="caller"
      submitTestId="button-confirm-dismiss"
    >
      <FormTextareaField
        control={form.control}
        name="note"
        label="Note (optional)"
        testId="input-dismiss-note"
        textareaProps={{ placeholder: "Reason for dismissal…" }}
      />
    </FormDialog>
  );
}
