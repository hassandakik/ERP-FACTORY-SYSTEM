import { z } from "zod";
import { toIsoLocalDate } from "@/lib/format/dates";

import { FormDialog } from "@/components/form-dialog/FormDialog";
import { FormNumberField, FormSelectField, FormTextField } from "@/components/form-dialog/FormDialogFields";
import { numberText, optionalText, requiredText } from "@/components/form-dialog/formSchemas";
import type { useContainerDetailModel } from "../useContainerDetailModel";

type Model = ReturnType<typeof useContainerDetailModel>;

export const freightPaymentSchema = z.object({
  paymentDate: requiredText(),
  amount: numberText({ positive: true }),
  method: optionalText(),
  reference: optionalText(),
});

export function emptyFreightPayment() {
  return { paymentDate: toIsoLocalDate(new Date()), amount: "", method: "", reference: "" };
}

const METHOD_OPTIONS = ["Cash", "Bank Transfer", "Mobile Money", "Check"].map((value) => ({ value, label: value }));

export function ContainerDetailDialog1({ model }: { model: Model }) {
  const { showPaymentDialog, setShowPaymentDialog, paymentForm, addPaymentMutation } = model;
  return (
    <FormDialog
      open={showPaymentDialog !== null}
      onOpenChange={(open) => {
        if (!open) setShowPaymentDialog(null);
      }}
      form={paymentForm}
      title="Record Payment"
      description="Record a payment toward this freight charge"
      resetValues={emptyFreightPayment}
      onSubmit={async (data) => {
        if (showPaymentDialog !== null) await addPaymentMutation.mutateAsync({ freightId: showPaymentDialog, data });
      }}
      pending={addPaymentMutation.isPending}
      submitLabel="Record Payment"
      pendingLabel="Recording..."
      otherErrors="caller"
      contentTestId="dialog-add-payment"
      submitTestId="button-submit-payment"
      cancelTestId="button-cancel-payment"
    >
      <div className="grid grid-cols-1 min-[480px]:grid-cols-2 gap-2">
        <FormTextField
          control={paymentForm.control}
          name="paymentDate"
          label="Payment Date"
          required
          testId="input-payment-date"
          inputProps={{ type: "date" }}
        />
        <FormNumberField
          control={paymentForm.control}
          name="amount"
          label="Amount"
          required
          testId="input-payment-amount"
          inputProps={{ step: "0.01", placeholder: "0.00" }}
        />
      </div>
      <div className="grid grid-cols-1 min-[480px]:grid-cols-2 gap-2">
        <FormSelectField
          control={paymentForm.control}
          name="method"
          label="Method"
          testId="select-payment-method"
          placeholder="Select method"
          options={METHOD_OPTIONS}
        />
        <FormTextField
          control={paymentForm.control}
          name="reference"
          label="Reference"
          testId="input-payment-reference"
          inputProps={{ placeholder: "Transaction ref" }}
        />
      </div>
    </FormDialog>
  );
}
