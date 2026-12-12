// Extracted from ./useFactoryDispatchBatchDetailState.tsx; built on FormDialog.
import type { Dispatch, SetStateAction } from "react";
import { z } from "zod";

import { FormDialog } from "@/components/form-dialog/FormDialog";
import { FormTextareaField } from "@/components/form-dialog/FormDialogFields";
import { FORM_MESSAGES } from "@/components/form-dialog/formSchemas";
import { useFormDialogForm } from "@/components/form-dialog/useFormDialogForm";
import { useFactoryDispatchBatchDetailState } from "./FactoryDispatchBatchDetailStateAndAddRideDialog";

// The reason is sent as typed (the server trims it); only a blank one is refused here.
const reopenSchema = z.object({ reason: z.string().refine((value) => value.trim() !== "", FORM_MESSAGES.required) });

export function FactoryDispatchReopenRideDialog({
  reopenRideId,
  setReopenRideId,
  reopenRideMutation,
}: {
  reopenRideId: number | null;
  setReopenRideId: Dispatch<SetStateAction<number | null>>;
  reopenRideMutation: ReturnType<typeof useFactoryDispatchBatchDetailState>["reopenRideMutation"];
}) {
  const form = useFormDialogForm(reopenSchema, { reason: "" });
  return (
    <FormDialog
      open={!!reopenRideId}
      onOpenChange={(open) => {
        if (!open) setReopenRideId(null);
      }}
      form={form}
      title="Reopen Truck Ride"
      description="Admin action. Provide a reason to reopen this dispatched ride."
      onSubmit={async (values) => {
        if (reopenRideId) await reopenRideMutation.mutateAsync({ rideId: reopenRideId, reason: values.reason });
      }}
      pending={reopenRideMutation.isPending}
      pendingLabel="Reopening..."
      submitLabel="Reopen Ride"
      otherErrors="caller"
      submitTestId="button-confirm-reopen-ride"
    >
      <FormTextareaField
        control={form.control}
        name="reason"
        label="Reason"
        required
        testId="textarea-reopen-reason"
        textareaProps={{ rows: 3, placeholder: "Reason for reopening..." }}
      />
    </FormDialog>
  );
}
