// Records a repayment of one advance (worker page and the payroll Advances tab).
import { FACTORY_ADVANCE_PATHS } from "@/lib/api/factoryAdvancePaths";
import type { ReactNode } from "react";
import type { Control } from "react-hook-form";
import { useQuery } from "@tanstack/react-query";
import { FormAccountField } from "@/components/form-dialog/FormAccountField";
import { FormDialog } from "@/components/form-dialog/FormDialog";
import { FormNumberField, FormTextField } from "@/components/form-dialog/FormDialogFields";
import { useLinkedDialogForm } from "@/components/form-dialog/useFormDialogForm";
import { useCompany } from "@/contexts/CompanyContext";
import { companyQueryKey } from "@/lib/companyQueryScope";
import type { CashAccount } from "@/pages/factory/factoryworkerdetail/types";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryStaffCatalog } from "@/i18n/catalog/factory-staff";
import type { useWorkerAdvanceRepayment } from "../factoryadvancestab/useWorkerAdvanceRepayment";

/** What the dialog's fields hold; the page that opens it keeps the values. */
interface RepaymentDraft {
  date: string;
  amount: string;
  cashAccountId: string;
  notes: string;
}

type RepaymentSetters = { [Field in keyof RepaymentDraft]: (value: string) => void };

interface RepaymentDialogProps {
  onClose: () => void;
  title: string;
  description: ReactNode;
  advanceDate: string;
  maxRepay: number;
  accountRequired: boolean;
  wrapAdminAction: (fn: () => void, label?: string) => void;
  repaymentMutation: ReturnType<typeof useWorkerAdvanceRepayment>;
  repayAdvanceId: number;
  repayment: RepaymentDraft;
  onChange: RepaymentSetters;
}

export function FactoryWorkerRepaymentDialog(props: RepaymentDialogProps) {
  const { t } = useModuleTranslation(factoryStaffCatalog);
  const { accountRequired, advanceDate, maxRepay, repayment, onChange } = props;
  const form = useLinkedDialogForm(repayment);
  const amount = Number(repayment.amount);
  const mostOwed = t("factory-staff.max", { maxRepay: maxRepay.toFixed(2) });
  const valid = isRepaymentValid(props, amount);
  const submitLabel =
    repayment.cashAccountId || accountRequired ? t("factory-staff.postReceipt") : t("factory-staff.recordRepayment");
  const record = () =>
    props.repaymentMutation.mutate({
      advanceId: props.repayAdvanceId,
      repaymentDate: repayment.date,
      amount: amount.toFixed(2),
      requireReceipt: accountRequired || Boolean(repayment.cashAccountId),
      cashAccountId: repayment.cashAccountId ? parseInt(repayment.cashAccountId) : undefined,
      notes: repayment.notes || undefined,
    });
  return (
    <FormDialog
      open
      onOpenChange={(open) => !open && props.onClose()}
      form={form}
      title={props.title}
      description={props.description}
      onSubmit={() => props.wrapAdminAction(record, submitLabel)}
      submit={{
        disabled: !valid,
        label: submitLabel,
        pendingLabel: t("factory-staff.saving2"),
        testId: "button-submit-repay",
      }}
      pending={props.repaymentMutation.isPending}
      cancel={{ label: t("factory-staff.cancel"), testId: "button-cancel-repay" }}
      otherErrors="caller"
    >
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <FormTextField
          control={form.control}
          name="date"
          label={t("factory-staff.date2")}
          onValueChange={onChange.date}
          inputProps={{ type: "date", min: advanceDate }}
          testId="input-repay-date"
        />
        <FormNumberField
          control={form.control}
          name="amount"
          label={t("factory-staff.amountReceivedUsd")}
          onValueChange={onChange.amount}
          inputProps={{ min: "0.01", max: maxRepay, step: "0.01", placeholder: mostOwed }}
          testId="input-repay-amount"
        />
      </div>
      <ReceivingAccountField control={form.control} accountRequired={accountRequired} onChange={onChange} />
      <FormTextField
        control={form.control}
        name="notes"
        label={t("factory-staff.notes")}
        onValueChange={onChange.notes}
        inputProps={{ placeholder: t("factory-staff.optionalNotes") }}
        testId="input-repay-notes"
      />
    </FormDialog>
  );
}

function ReceivingAccountField({
  control,
  accountRequired,
  onChange,
}: Pick<RepaymentDialogProps, "accountRequired" | "onChange"> & { control: Control<RepaymentDraft> }) {
  const { t } = useModuleTranslation(factoryStaffCatalog);
  const { selectedCompany } = useCompany();
  const { data: cashAccounts, isError } = useQuery<CashAccount[]>({
    queryKey: companyQueryKey(FACTORY_ADVANCE_PATHS.receivingCashAccounts, selectedCompany?.id),
    enabled: Boolean(selectedCompany?.id),
  });
  return (
    <div className="space-y-2">
      <FormAccountField
        control={control}
        name="cashAccountId"
        label={t("factory-staff.receivingCashOrBank", {
          value: accountRequired ? "" : ` ${t("factory-staff.optional")}`,
        })}
        onValueChange={onChange.cashAccountId}
        options={(cashAccounts || []).map((account) => ({ value: String(account.id), name: account.name }))}
        placeholder={t("factory-staff.selectCashOrBank")}
        testId="select-repay-cash-account"
      />
      {isError && <p className="text-sm text-destructive">{t("factory-staff.couldNotLoadReceiving")}</p>}
      {cashAccounts?.length === 0 && <p className="text-sm text-muted-foreground">{t("factory-staff.noCashOrBank")}</p>}
    </div>
  );
}

/** Up to two decimals, no more than what is owed, not before the advance. */
function isRepaymentValid(
  { accountRequired, advanceDate, maxRepay, repayment }: RepaymentDialogProps,
  amount: number
): boolean {
  return (
    /^\d*\.?\d{0,2}$/.test(repayment.amount) &&
    amount > 0 &&
    amount <= maxRepay &&
    Boolean(repayment.date && repayment.date >= advanceDate) &&
    (!accountRequired || Boolean(repayment.cashAccountId))
  );
}
