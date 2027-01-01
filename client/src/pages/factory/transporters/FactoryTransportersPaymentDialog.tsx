/** Records a charge owed to a transporter, or a payment made to one. */
import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { z } from "zod";

import { FormAccountField } from "@/components/form-dialog/FormAccountField";
import { FormDialog } from "@/components/form-dialog/FormDialog";
import { FormNumberField, FormTextareaField, FormTextField } from "@/components/form-dialog/FormDialogFields";
import { numberText, requiredChoice } from "@/components/form-dialog/formSchemas";
import { useFormDialogForm } from "@/components/form-dialog/useFormDialogForm";
import { useCompany } from "@/contexts/CompanyContext";
import { useAdminOverride } from "@/hooks/use-admin-override";
import { useSaveAction } from "@/hooks/use-save-action";
import { useExistingRecordChangeAccess } from "@/hooks/useExistingRecordChangeAccess";
import { factoryLoadingCatalog } from "@/i18n/catalog/factory-loading";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { companyQueryKey } from "@/lib/companyQueryScope";
import { toIsoLocalDate } from "@/lib/format/dates";
import { apiRequest } from "@/lib/queryClient";
import { API, type LedgerAccount } from "./AccountSelect";
export { API, type Transporter, type TransporterDetail } from "./AccountSelect";

interface TransporterEntryDialogProps {
  transporterId: number;
  open: boolean;
  onClose: () => void;
}

const entrySchema = z.object({
  amount: numberText(),
  txDate: z.string(),
  description: z.string(),
  accountId: requiredChoice(),
});
type TransporterEntry = z.infer<typeof entrySchema>;

const CHARGE = {
  path: "charges",
  accountTypes: ["Expense", "Direct Expense", "Indirect Expense"],
  body: ({ accountId, ...entry }: TransporterEntry) => ({ ...entry, expenseAccountId: parseInt(accountId) }),
  titleKey: "factory-loading.recordCharge",
  explanation: "factory-loading.drExpenseAccountCr",
  account: "factory-loading.expenseAccount",
  chooseAccount: "factory-loading.selectExpenseAccount",
  descriptionExample: "factory-loading.eGContainerOffload",
  saved: "factory-loading.chargeRecorded",
  testIds: { field: "input-charge", save: "button-save-charge" },
} as const;

const PAYMENT = {
  path: "payments",
  accountTypes: ["Cash", "Bank"],
  body: ({ accountId, ...entry }: TransporterEntry) => ({ ...entry, cashAccountId: parseInt(accountId) }),
  titleKey: "factory-loading.recordPayment",
  explanation: "factory-loading.drTransporterAccountCr",
  account: "factory-loading.cashBankAccount",
  chooseAccount: "factory-loading.selectCashAccount",
  descriptionExample: "factory-loading.eGPaymentFor",
  saved: "factory-loading.paymentRecorded",
  testIds: { field: "input-payment", save: "button-save-payment" },
} as const;

export function ChargeDialog(props: TransporterEntryDialogProps) {
  return <TransporterEntryDialog {...props} kind={CHARGE} />;
}

export function PaymentDialog(props: TransporterEntryDialogProps) {
  return <TransporterEntryDialog {...props} kind={PAYMENT} />;
}

function TransporterEntryDialog({
  transporterId,
  open,
  onClose,
  kind,
}: TransporterEntryDialogProps & { kind: typeof CHARGE | typeof PAYMENT }) {
  const { t } = useModuleTranslation(factoryLoadingCatalog);
  const { selectedCompany } = useCompany();
  const { wrapAdminAction, AdminDialog } = useAdminOverride();
  const recordChanges = useExistingRecordChangeAccess();
  // The date and account of the last entry are offered again for the next one.
  const [startValues, setStartValues] = useState<TransporterEntry>(() => ({
    amount: "",
    txDate: toIsoLocalDate(new Date()),
    description: "",
    accountId: "",
  }));
  const form = useFormDialogForm(entrySchema, startValues);

  const { data: accounts = [] } = useQuery<LedgerAccount[]>({
    queryKey: companyQueryKey("/api/factory/transporter-accounts", selectedCompany?.id),
    enabled: open && Boolean(selectedCompany?.id),
  });

  const save = useSaveAction({
    mutationFn: async (entry: TransporterEntry) => {
      if (!recordChanges.allowed) throw new Error(recordChanges.reason ?? "");
      return apiRequest("POST", `${API}/${transporterId}/${kind.path}`, kind.body(entry));
    },
    invalidate: [[API], companyQueryKey(API, selectedCompany?.id, transporterId)],
    success: t(kind.saved),
    onSaved: (_saved, entry) => {
      setStartValues({ ...entry, amount: "", description: "" });
      onClose();
    },
    errorTitle: t("factory-loading.saveFailed"),
  });
  const accountTypes: readonly string[] = kind.accountTypes;

  return (
    <>
      <FormDialog
        open={open}
        onOpenChange={(next) => !next && onClose()}
        form={form}
        title={t(kind.titleKey)}
        resetValues={startValues}
        onSubmit={(entry) => wrapAdminAction(() => save.mutate(entry), t(kind.titleKey))}
        pending={save.isPending}
        submit={{ label: t(kind.titleKey), testId: kind.testIds.save }}
        otherErrors="caller"
        contentClassName="max-w-md"
      >
        <p className="text-xs text-muted-foreground">{t(kind.explanation)}</p>
        <FormNumberField
          control={form.control}
          name="amount"
          label={t("factory-loading.amount2")}
          testId={`${kind.testIds.field}-amount`}
          inputProps={{ step: "0.01", "aria-label": t("factory-loading.amount3") }}
        />
        <FormTextField
          control={form.control}
          name="txDate"
          label={t("factory-loading.date2")}
          testId={`${kind.testIds.field}-date`}
          inputProps={{ type: "date", "aria-label": t("factory-loading.date") }}
        />
        <FormAccountField
          control={form.control}
          name="accountId"
          label={t(kind.account)}
          options={accounts
            .filter((account) => accountTypes.includes(account.accountType))
            .map((account) => ({ value: String(account.id), name: account.name }))}
          placeholder={t(kind.chooseAccount)}
        />
        <FormTextareaField
          control={form.control}
          name="description"
          label={t("factory-loading.description")}
          testId={`${kind.testIds.field}-desc`}
          textareaProps={{ rows: 2, placeholder: t(kind.descriptionExample) }}
        />
      </FormDialog>
      {AdminDialog}
    </>
  );
}
