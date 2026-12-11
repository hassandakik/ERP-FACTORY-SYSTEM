/**
 * RecordAdvanceDialog — extracted from AdvancesView.tsx during the Phase 4 split.
 * The form is built on FormDialog; the page keeps the starting values in `form`.
 */
import { z } from "zod";

import { UnifiedAccountPicker } from "@/components/accounts/UnifiedAccountPicker";
import { FormDialog } from "@/components/form-dialog/FormDialog";
import {
  FormNumberField,
  FormSelectField,
  FormTextareaField,
  FormTextField,
} from "@/components/form-dialog/FormDialogFields";
import { numberText, optionalText, requiredChoice, requiredText } from "@/components/form-dialog/formSchemas";
import { useFormDialogForm } from "@/components/form-dialog/useFormDialogForm";
import { FormField, FormItem, FormLabel } from "@/components/ui/form";
import type { useAdvancesModel } from "../advances/useAdvancesModel";

type AdvancesModel = ReturnType<typeof useAdvancesModel>;

const advanceSchema = z.object({
  workerId: requiredChoice(),
  advanceDate: requiredText(),
  amount: numberText({ positive: true }),
  cashAccountId: z.string(),
  repaymentType: requiredChoice(),
  notes: optionalText(),
});

const REPAYMENT_OPTIONS = [
  { value: "salary_deduction", label: "Deduct from Salary" },
  { value: "manual_repayment", label: "Manual Repayment (Loan)" },
];

export function RecordAdvanceDialog({
  addOpen,
  cashAccounts,
  createMutation,
  form: startValues,
  setAddOpen,
  workers,
}: {
  addOpen: AdvancesModel["addOpen"];
  cashAccounts: AdvancesModel["cashAccounts"];
  createMutation: AdvancesModel["createMutation"];
  form: AdvancesModel["form"];
  setAddOpen: AdvancesModel["setAddOpen"];
  workers: AdvancesModel["workers"];
}) {
  const form = useFormDialogForm(advanceSchema, startValues);
  return (
    <FormDialog
      open={addOpen}
      onOpenChange={setAddOpen}
      form={form}
      title="Record Advance"
      description="Give a cash advance to a factory worker"
      resetValues={() => ({ ...startValues })}
      onSubmit={(values) => createMutation.mutateAsync(values)}
      pending={createMutation.isPending}
      submitLabel="Record Advance"
      pendingLabel="Saving..."
      otherErrors="caller"
      submitTestId="button-submit-advance"
      cancelTestId="button-cancel-advance"
    >
      <FormSelectField
        control={form.control}
        name="workerId"
        label="Worker"
        required
        testId="select-advance-worker"
        placeholder="Select worker"
        options={(workers || []).map((w) => ({ value: String(w.id), label: w.fullName }))}
      />
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <FormTextField
          control={form.control}
          name="advanceDate"
          label="Date"
          required
          testId="input-advance-date"
          inputProps={{ type: "date" }}
        />
        <FormNumberField
          control={form.control}
          name="amount"
          label="Amount ($)"
          required
          testId="input-advance-amount"
          inputProps={{ min: "0", step: "0.01", placeholder: "0.00" }}
        />
      </div>
      <FormField
        control={form.control}
        name="cashAccountId"
        render={({ field }) => (
          <FormItem>
            <FormLabel>Cash Account</FormLabel>
            <UnifiedAccountPicker
              options={(cashAccounts || []).map((account) => ({ value: String(account.id), name: account.name }))}
              value={field.value}
              onChange={field.onChange}
              placeholder="Select cash account (optional)"
              testId="select-advance-cash-account"
            />
          </FormItem>
        )}
      />
      <FormSelectField
        control={form.control}
        name="repaymentType"
        label="Repayment Type"
        testId="select-advance-repayment-type"
        options={REPAYMENT_OPTIONS}
      />
      <FormTextareaField
        control={form.control}
        name="notes"
        label="Notes"
        testId="input-advance-notes"
        textareaProps={{ placeholder: "Optional notes", className: "resize-none" }}
      />
    </FormDialog>
  );
}
