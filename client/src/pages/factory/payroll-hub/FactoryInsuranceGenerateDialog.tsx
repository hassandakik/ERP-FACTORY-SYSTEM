// Extracted from ./FactoryInsurance.tsx
import type { Dispatch, SetStateAction } from "react";
import { z } from "zod";

import { FormDialog } from "@/components/form-dialog/FormDialog";
import { FormSelectField } from "@/components/form-dialog/FormDialogFields";
import { requiredChoice } from "@/components/form-dialog/formSchemas";
import { useFormDialogForm } from "@/components/form-dialog/useFormDialogForm";
import { MONTHS, YEARS } from "../factoryinsurance/utils";
import type { useFactoryInsuranceState } from "./useFactoryInsuranceState";

const periodSchema = z.object({ month: requiredChoice(), year: requiredChoice() });
const MONTH_OPTIONS = MONTHS.map((label, i) => ({ value: String(i + 1), label }));
const YEAR_OPTIONS = YEARS.map((y) => ({ value: String(y), label: String(y) }));

export function FactoryInsuranceGenerateDialog({
  showGenDialog,
  setShowGenDialog,
  genMonth,
  setGenMonth,
  genYear,
  setGenYear,
  generateMutation,
}: {
  showGenDialog: boolean;
  setShowGenDialog: Dispatch<SetStateAction<boolean>>;
  genMonth: number;
  setGenMonth: Dispatch<SetStateAction<number>>;
  genYear: number;
  setGenYear: Dispatch<SetStateAction<number>>;
  generateMutation: ReturnType<typeof useFactoryInsuranceState>["generateMutation"];
}) {
  const form = useFormDialogForm(periodSchema, { month: String(genMonth), year: String(genYear) });
  return (
    <FormDialog
      open={showGenDialog}
      onOpenChange={(v) => !v && setShowGenDialog(false)}
      form={form}
      title="Generate Insurance Entries"
      description="Posts a journal voucher for all active members: Dr Insurance Expense / Cr each member's personal account. Members whose start date falls within the month are prorated."
      resetValues={() => ({ month: String(genMonth), year: String(genYear) })}
      // The mutation reads the period from the page state, which the selects keep in step.
      onSubmit={() => generateMutation.mutateAsync()}
      pending={generateMutation.isPending}
      submitLabel="Generate"
      pendingLabel="Generate"
      confirmDiscard={false}
      otherErrors="caller"
      contentClassName="max-w-sm"
      submitTestId="button-confirm-gen"
      cancelTestId="button-cancel-gen"
    >
      <div className="grid grid-cols-2 gap-3">
        <FormSelectField
          control={form.control}
          name="month"
          label="Month"
          testId="select-gen-month"
          options={MONTH_OPTIONS}
          onValueChange={(v) => setGenMonth(parseInt(v))}
        />
        <FormSelectField
          control={form.control}
          name="year"
          label="Year"
          testId="select-gen-year"
          options={YEAR_OPTIONS}
          onValueChange={(v) => setGenYear(parseInt(v))}
        />
      </div>
    </FormDialog>
  );
}
