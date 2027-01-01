// Extracted from ./PayrollPaymentDialogs.tsx
import type { Dispatch, SetStateAction } from "react";
import { z } from "zod";
import { FormAccountField } from "@/components/form-dialog/FormAccountField";
import { FormDialog } from "@/components/form-dialog/FormDialog";
import { FormTextField } from "@/components/form-dialog/FormDialogFields";
import { requiredText } from "@/components/form-dialog/formSchemas";
import { useFormDialogForm } from "@/components/form-dialog/useFormDialogForm";
import type { CashAccount } from "@/pages/factory/factorypayrolltab/types";
import type { FactoryPayrollState } from "../useFactoryPayroll";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryPayrollCatalog } from "@/i18n/catalog/factory-payroll";

const payWorkerSchema = z.object({ paymentDate: requiredText(), cashAccountId: z.string() });

export function PayrollPayWorkerDialog({
  payOpen,
  setPayOpen,
  setPayTargetId,
  payPaymentDate,
  setPayPaymentDate,
  cashAccounts,
  payTargetId,
  markPaidMutation,
}: {
  payOpen: boolean;
  setPayOpen: Dispatch<SetStateAction<boolean>>;
  setPayTargetId: Dispatch<SetStateAction<number | null>>;
  payPaymentDate: string;
  setPayPaymentDate: Dispatch<SetStateAction<string>>;
  cashAccounts: CashAccount[] | undefined;
  payTargetId: number | null;
  markPaidMutation: { payroll: FactoryPayrollState }["payroll"]["markPaidMutation"];
}) {
  const { t } = useModuleTranslation(factoryPayrollCatalog);
  const startValues = { paymentDate: payPaymentDate, cashAccountId: "" };
  const form = useFormDialogForm(payWorkerSchema, startValues);
  return (
    <FormDialog
      open={payOpen}
      onOpenChange={(open) => {
        if (open) return;
        setPayOpen(false);
        setPayTargetId(null);
      }}
      form={form}
      title={t("factory-payroll.payWorker")}
      description={t("factory-payroll.selectThePaymentDate")}
      resetValues={startValues}
      onSubmit={async (values) => {
        if (!payTargetId) return;
        // The next worker's payment starts with the same date.
        setPayPaymentDate(values.paymentDate);
        await markPaidMutation.mutateAsync({
          id: payTargetId,
          cashId: values.cashAccountId,
          paymentDate: values.paymentDate,
        });
      }}
      pending={markPaidMutation.isPending}
      submit={{
        label: t("factory-payroll.confirmPayment"),
        pendingLabel: t("factory-payroll.saving"),
        testId: "button-confirm-pay",
      }}
      otherErrors="caller"
      contentTestId="dialog-mark-paid"
    >
      <FormTextField
        control={form.control}
        name="paymentDate"
        label={t("factory-payroll.paymentDate")}
        required
        testId="input-pay-payment-date"
        inputProps={{ type: "date" }}
      />
      <FormAccountField
        control={form.control}
        name="cashAccountId"
        label={t("factory-payroll.cashBankAccount")}
        options={(cashAccounts ?? []).map((a) => ({ value: String(a.id), name: a.name }))}
        placeholder={t("factory-payroll.selectAccount")}
        testId="select-pay-cash-account"
      />
    </FormDialog>
  );
}
