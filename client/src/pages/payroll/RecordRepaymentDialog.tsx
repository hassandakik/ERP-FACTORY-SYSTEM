// Extracted from ./AdvancesTab.tsx
import type { ClientErrorLike } from "@/lib/clientError";
import { toIsoLocalDate } from "@/lib/format/dates";
import type { Dispatch, SetStateAction } from "react";
import type { UseMutationResult } from "@tanstack/react-query";

import { FormDialog } from "@/components/form-dialog/FormDialog";
import { FormNumberField, FormTextField } from "@/components/form-dialog/FormDialogFields";
import { type SalaryAdvance } from "./payrollSchemas";
import type { useAdvancesTabState } from "./useAdvancesTabState";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { payrollCatalog } from "@/i18n/catalog/payroll";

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
  deductionMutation: UseMutationResult<
    Response,
    ClientErrorLike,
    { deductionAmount: string; payrollMonth: string },
    unknown
  >;
}) {
  const { t, tNode } = useModuleTranslation(payrollCatalog);
  return (
    <FormDialog
      open={deductionDialogOpen}
      onOpenChange={setDeductionDialogOpen}
      form={deductionForm}
      title={t("payroll.recordRepayment")}
      description={<>{tNode("payroll.manuallyRecord", { employeeName: selectedAdvance?.employeeName })}</>}
      resetValues={() => ({
        deductionAmount: selectedAdvance?.remainingBalance ?? "",
        payrollMonth: toIsoLocalDate(new Date()).slice(0, 7),
      })}
      onSubmit={(data) => deductionMutation.mutateAsync(data)}
      pending={deductionMutation.isPending}
      submitLabel={t("payroll.submitRepayment")}
      otherErrors="caller"
      contentClassName="max-w-md"
      submitTestId="button-save-repayment"
    >
      <FormNumberField
        control={deductionForm.control}
        name="deductionAmount"
        label={t("payroll.repaymentAmount")}
        required
        testId="input-repayment-amount"
        inputProps={{ step: "0.01" }}
      />
      <FormTextField
        control={deductionForm.control}
        name="payrollMonth"
        label={t("payroll.referenceMonthYyyyMm")}
        required
        testId="input-repayment-month"
        inputProps={{ type: "month" }}
      />
    </FormDialog>
  );
}
