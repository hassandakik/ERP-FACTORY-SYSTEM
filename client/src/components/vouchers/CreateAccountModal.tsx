import { useForm } from "react-hook-form";
import { zodResolver } from "@/lib/form-resolver";
import { z } from "zod";
import { apiRequest } from "@/lib/queryClient";
import { API } from "@/lib/api/endpoints";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { vouchersText, vouchersCatalog } from "@/i18n/catalog/vouchers";
import { useSaveAction } from "@/hooks/use-save-action";
import { FormDialog } from "@/components/form-dialog/FormDialog";
import { FormTextField, FormSelectField } from "@/components/form-dialog/FormDialogFields";

const accountTypes = [
  "Indirect Expense",
  "Direct Expense",
  "Income",
  "Asset",
  "Liability",
  "Equity",
  "Bank",
  "Cash",
  "Accounts Payable",
  "Loans",
] as const;

const subTypeOptions: Record<string, string[]> = {
  Expense: ["Direct Expense", "Indirect Expense"],
  Income: ["Direct Income", "Indirect Income"],
  Asset: ["Current Asset", "Fixed Asset", "Input Tax", "Tax Receivable"],
  Liability: ["Current Liability", "Long-term Liability", "Loans Payable", "Output Tax", "Tax Payable"],
};

function normalizeLedgerType(selection: string): { accountType: string; subType?: string } {
  if (selection === "Indirect Expense") return { accountType: "Expense", subType: "Indirect Expense" };
  if (selection === "Direct Expense") return { accountType: "Expense", subType: "Direct Expense" };
  if (["Asset", "Liability", "Equity", "Income", "Expense"].includes(selection)) return { accountType: selection };
  return { accountType: selection };
}

const createAccountSchema = z.object({
  name: z
    .string()
    .min(1, { error: () => vouchersText("vouchers.nameIsRequired") })
    .refine((val) => val.trim().length > 0, { error: () => vouchersText("vouchers.nameCannotBeEmpty") }),
  accountType: z.string().min(1, { error: () => vouchersText("vouchers.accountTypeIsRequired") }),
  subType: z.string().optional(),
});

type CreateAccountFormData = z.infer<typeof createAccountSchema>;

interface CreateAccountModalProps {
  open: boolean;
  onClose: () => void;
  companyId: number;
  onAccountCreated: (account: { id: number; name: string; type: string }) => void;
  defaultAccountType?: string;
  apiRequestFn?: typeof apiRequest;
}

export function CreateAccountModal({
  open,
  onClose,
  companyId,
  onAccountCreated,
  defaultAccountType,
  apiRequestFn,
}: CreateAccountModalProps) {
  const { t } = useModuleTranslation(vouchersCatalog);
  const req = apiRequestFn ?? apiRequest;

  const emptyAccount = { name: "", accountType: defaultAccountType || "", subType: "" };
  const form = useForm<CreateAccountFormData>({
    resolver: zodResolver(createAccountSchema),
    defaultValues: emptyAccount,
  });

  const selectedAccountType = form.watch("accountType");
  const availableSubTypes = subTypeOptions[normalizeLedgerType(selectedAccountType).accountType] || [];

  const createMutation = useSaveAction({
    mutationFn: async (data: CreateAccountFormData) => {
      const normalized = normalizeLedgerType(data.accountType);
      const payload = {
        companyId,
        name: data.name.trim(),
        accountType: normalized.accountType,
        subType: normalized.subType || data.subType || undefined,
      };
      const res = await req("POST", API.ledgerAccounts.list.path, payload);
      return await res.json();
    },
    invalidate: [
      ["/api/accounts/voucher-sidebar", companyId],
      [API.ledgerAccounts.list.path, companyId],
    ],
    waitForRefresh: true,
    success: (newAccount) => ({
      title: t("vouchers.accountCreated"),
      description: t("vouchers.hasBeenCreatedAnd", { name: newAccount.name }),
    }),
    onSaved: (newAccount) => {
      onAccountCreated({
        id: newAccount.id,
        name: newAccount.name,
        type: "ledger",
      });
      form.reset(emptyAccount);
      onClose();
    },
    errorTitle: t("vouchers.saveFailed"),
    errorFallback: t("vouchers.failedToCreateAccount"),
  });

  const handleClose = () => {
    form.reset(emptyAccount);
    onClose();
  };

  return (
    <FormDialog
      open={open}
      onOpenChange={(isOpen) => !isOpen && handleClose()}
      form={form}
      resetValues={() => form.getValues()}
      title={t("vouchers.createNewAccount")}
      submit={{
        whenInvalid: true,
        label: t("vouchers.createAccount"),
        pendingLabel: t("vouchers.creating"),
        testId: "button-create-account",
      }}
      onSubmit={(data) => createMutation.mutateAsync(data)}
      otherErrors="caller"
      pending={createMutation.isPending}
      cancel={{ label: t("vouchers.cancel"), testId: "button-cancel" }}
      contentClassName="sm:max-w-md"
      contentTestId="modal-create-account"
    >
      <FormTextField
        control={form.control}
        name="name"
        label={t("vouchers.accountName")}
        inputProps={{ placeholder: t("vouchers.eGOfficeSupplies"), autoFocus: true }}
        testId="input-account-name"
      />
      <FormSelectField
        control={form.control}
        name="accountType"
        label={t("vouchers.accountType")}
        placeholder={t("vouchers.selectType")}
        options={accountTypes.map((type) => ({ value: type, label: type, testId: `option-type-${type}` }))}
        testId="select-account-type"
      />
      {availableSubTypes.length > 0 && (
        <FormSelectField
          control={form.control}
          name="subType"
          label={t("vouchers.subTypeOptional")}
          placeholder={t("vouchers.selectSubType")}
          options={availableSubTypes.map((subType) => ({ value: subType, label: subType }))}
          testId="select-sub-type"
        />
      )}
    </FormDialog>
  );
}
