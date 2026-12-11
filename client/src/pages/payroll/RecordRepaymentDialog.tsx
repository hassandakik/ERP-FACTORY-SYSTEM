// Extracted from ./AdvancesTab.tsx
import { toIsoLocalDate } from "@/lib/format/dates";
import type { Dispatch, SetStateAction } from "react";
import type { UseMutationResult } from "@tanstack/react-query";

import { FormDialog } from "@/components/form-dialog/FormDialog";
import { FormNumberField, FormTextField } from "@/components/form-dialog/FormDialogFields";
import { type SalaryAdvance } from "./payrollSchemas";
import type { useAdvancesTabState } from "./useAdvancesTabState";

export function RecordRepaymentDialog({
  deductionDialogOpen,
  setDeductionDialogOpen,
  selectedAdvance,
  deductionForm,
  deductionMutation,
}: {
  deductionDialogOpen: boolean;
  setDeductionDialogOpen: Dispatch<SetStateAction<boolean>>;
  selectedAdvance: SalaryAdvance | null;
  deductionForm: ReturnType<typeof useAdvancesTabState>["deductionForm"];
  deductionMutation: UseMutationResult<Response, Error, { deductionAmount: string; payrollMonth: string }, unknown>;
}) {
  return (
    <FormDialog
      open={deductionDialogOpen}
      onOpenChange={setDeductionDialogOpen}
      form={deductionForm}
      title="Record Repayment"
      description={<>Manually record a repayment for {selectedAdvance?.employeeName}.</>}
      resetValues={() => ({
        deductionAmount: selectedAdvance?.remainingBalance ?? "",
        payrollMonth: toIsoLocalDate(new Date()).slice(0, 7),
      })}
      onSubmit={(data) => deductionMutation.mutateAsync(data)}
      pending={deductionMutation.isPending}
      submitLabel="Submit Repayment"
      otherErrors="caller"
      contentClassName="max-w-md"
      submitTestId="button-save-repayment"
    >
      <FormNumberField
        control={deductionForm.control}
        name="deductionAmount"
        label="Repayment Amount"
        required
        testId="input-repayment-amount"
        inputProps={{ step: "0.01" }}
      />
      <FormTextField
        control={deductionForm.control}
        name="payrollMonth"
        label="Reference Month (YYYY-MM)"
        required
        testId="input-repayment-month"
        inputProps={{ type: "month" }}
      />
    </FormDialog>
  );
}
