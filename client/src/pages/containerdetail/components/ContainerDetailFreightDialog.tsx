// Extracted from ./ContainerDetailErpView.tsx to keep that module under the source-size cap.
import { z } from "zod";

import { FormDialog } from "@/components/form-dialog/FormDialog";
import {
  FormNumberField,
  FormSelectField,
  FormTextareaField,
  FormTextField,
} from "@/components/form-dialog/FormDialogFields";
import { numberText, optionalText, requiredChoice } from "@/components/form-dialog/formSchemas";
import type { useContainerDetailModel } from "../useContainerDetailModel";

type Model = ReturnType<typeof useContainerDetailModel>;

export const freightChargeSchema = z.object({
  vendorName: optionalText(),
  freightAmount: numberText({ positive: true }),
  currency: requiredChoice(),
  dueDate: optionalText(),
  notes: optionalText(),
});

export function emptyFreightCharge() {
  return { vendorName: "", freightAmount: "", currency: "USD", dueDate: "", notes: "" };
}

const CURRENCY_OPTIONS = [
  { value: "USD", label: "USD" },
  { value: "XOF", label: "XOF (CFA)" },
  { value: "EUR", label: "EUR" },
];

/** "Add Freight Charge" dialog of the ERP container view (never open for a Properties container). */
export function ContainerDetailFreightDialog({
  model,
  isPropertiesContainer,
}: {
  model: Model;
  isPropertiesContainer: boolean;
}) {
  const { showFreightDialog, setShowFreightDialog, freightForm, addFreightMutation } = model;
  return (
    <FormDialog
      open={!isPropertiesContainer && showFreightDialog}
      onOpenChange={setShowFreightDialog}
      form={freightForm}
      title="Add Freight Charge"
      description="Record a freight/shipping charge for this container"
      resetValues={emptyFreightCharge}
      onSubmit={(data) => addFreightMutation.mutateAsync(data)}
      pending={addFreightMutation.isPending}
      submitLabel="Add Freight"
      pendingLabel="Adding..."
      otherErrors="caller"
      contentTestId="dialog-add-freight"
      submitTestId="button-submit-freight"
      cancelTestId="button-cancel-freight"
    >
      <FormTextField
        control={freightForm.control}
        name="vendorName"
        label="Vendor Name"
        testId="input-freight-vendor"
        inputProps={{ placeholder: "Shipping company" }}
      />
      <div className="grid grid-cols-1 min-[480px]:grid-cols-2 gap-2">
        <FormNumberField
          control={freightForm.control}
          name="freightAmount"
          label="Amount"
          required
          testId="input-freight-amount"
          inputProps={{ step: "0.01", placeholder: "0.00" }}
        />
        <FormSelectField
          control={freightForm.control}
          name="currency"
          label="Currency"
          testId="select-freight-currency"
          options={CURRENCY_OPTIONS}
        />
      </div>
      <FormTextField
        control={freightForm.control}
        name="dueDate"
        label="Due Date (optional)"
        testId="input-freight-due"
        inputProps={{ type: "date" }}
      />
      <FormTextareaField
        control={freightForm.control}
        name="notes"
        label="Notes (optional)"
        testId="input-freight-notes"
        textareaProps={{ placeholder: "Additional details" }}
      />
    </FormDialog>
  );
}
