import { usePayrollPaymentCurrency, PayrollCurrencyControl } from "./PayrollCurrencyControl";
import { UnifiedAccountPicker } from "@/components/accounts/UnifiedAccountPicker";
import type { UseFormReturn } from "react-hook-form";
import type { Employee } from "@shared/schema";
import type { PayrollMutation } from "./payrollContracts";
import type { AccountOption } from "./payrollTypes";
import type { WithdrawalFormData } from "./payrollSchemas";
import { FormControl, FormField, FormItem, FormLabel, FormMessage } from "@/components/ui/form";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Input } from "@/components/ui/input";
import { NumericInput } from "@/components/ui/numeric-input";
import { Textarea } from "@/components/ui/textarea";
import { FormDialog } from "@/components/form-dialog/FormDialog";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { payrollCatalog } from "@/i18n/catalog/payroll";

export interface WithdrawalDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  selectedEmployee: Employee | null;
  form: UseFormReturn<WithdrawalFormData>;
  mutation: PayrollMutation<WithdrawalFormData>;
  cashAccounts: AccountOption[];
  bankAccounts: AccountOption[];
  bankAccountsLoading: boolean;
}

export function WithdrawalDialog({
  open,
  onOpenChange,
  selectedEmployee,
  form,
  mutation,
  cashAccounts,
  bankAccounts,
  bankAccountsLoading,
}: WithdrawalDialogProps) {
  const { t, tNode } = useModuleTranslation(payrollCatalog);
  const fx = usePayrollPaymentCurrency(form.watch("date"), open);
  return (
    <FormDialog
      open={open}
      onOpenChange={onOpenChange}
      contentTestId="dialog-withdrawal"
      form={form}
      resetValues={() => form.getValues()}
      title={t("payroll.withdrawSalary")}
      description={tNode("payroll.withdrawSBalance", {
        firstName: selectedEmployee?.firstName,
        lastName: selectedEmployee?.lastName,
        currentBalance: selectedEmployee?.currentBalance,
      })}
      submit={{
        whenInvalid: true,
        disabled: fx.blocked,
        label: t("payroll.withdraw"),
        pendingLabel: t("payroll.processing"),
        testId: "button-submit-withdrawal",
      }}
      onSubmit={async (data) => {
        if (!fx.blocked) await mutation.mutateAsync({ ...data, ...fx.payload });
      }}
      otherErrors="caller"
      submitKey="none"
      pending={mutation.isPending}
      cancel={{ label: t("payroll.cancel"), testId: "button-cancel-withdrawal" }}
    >
      <PayrollCurrencyControl fx={fx} amount={form.watch("amount")} input="native" />
      <FormField
        control={form.control}
        name="amount"
        render={({ field }) => (
          <FormItem>
            <FormLabel>{tNode("payroll.amountLabel", { currency: fx.currency })}</FormLabel>
            <FormControl>
              <NumericInput step="0.01" placeholder="0.00" {...field} data-testid="input-withdrawal-amount" />
            </FormControl>
            <FormMessage />
          </FormItem>
        )}
      />

      <FormField
        control={form.control}
        name="paymentAccountType"
        render={({ field }) => (
          <FormItem>
            <FormLabel>{t("payroll.payment")}</FormLabel>
            <Select onValueChange={field.onChange} value={field.value}>
              <FormControl>
                <SelectTrigger data-testid="select-withdrawal-account-type">
                  <SelectValue placeholder={t("payroll.selectAccountType")} />
                </SelectTrigger>
              </FormControl>
              <SelectContent>
                <SelectItem value="bank">{t("payroll.bankAccount")}</SelectItem>
                <SelectItem value="cash">{t("payroll.cashAccount")}</SelectItem>
              </SelectContent>
            </Select>
            <FormMessage />
          </FormItem>
        )}
      />

      <WithdrawalAccountField
        form={form}
        cashAccounts={cashAccounts}
        bankAccounts={bankAccounts}
        bankAccountsLoading={bankAccountsLoading}
      />

      <FormField
        control={form.control}
        name="date"
        render={({ field }) => (
          <FormItem>
            <FormLabel>{t("payroll.date")}</FormLabel>
            <FormControl>
              <Input type="date" {...field} data-testid="input-withdrawal-date" />
            </FormControl>
            <FormMessage />
          </FormItem>
        )}
      />

      <FormField
        control={form.control}
        name="notes"
        render={({ field }) => (
          <FormItem>
            <FormLabel>{t("payroll.notesOptional")}</FormLabel>
            <FormControl>
              <Textarea placeholder={t("payroll.additionalNotes")} {...field} data-testid="input-withdrawal-notes" />
            </FormControl>
            <FormMessage />
          </FormItem>
        )}
      />
    </FormDialog>
  );
}

function WithdrawalAccountField({
  form,
  cashAccounts,
  bankAccounts,
  bankAccountsLoading,
}: Pick<WithdrawalDialogProps, "form" | "cashAccounts" | "bankAccounts" | "bankAccountsLoading">) {
  const { t } = useModuleTranslation(payrollCatalog);
  return (
    <FormField
      control={form.control}
      name="paymentAccountId"
      render={({ field }) => (
        <FormItem>
          <FormLabel>
            {form.watch("paymentAccountType") === "cash" ? t("payroll.cashAccount") : t("payroll.bankAccount")}
          </FormLabel>
          <UnifiedAccountPicker
            options={(form.watch("paymentAccountType") === "cash" ? cashAccounts : (bankAccounts ?? [])).flatMap(
              (account) => (account.name?.trim() ? [{ value: String(account.id), name: account.name }] : [])
            )}
            value={field.value}
            onChange={field.onChange}
            placeholder={
              bankAccountsLoading && form.watch("paymentAccountType") !== "cash"
                ? t("payroll.loadingBankAccounts")
                : t("payroll.selectAccount")
            }
            disabled={bankAccountsLoading && form.watch("paymentAccountType") !== "cash"}
            testId="select-withdrawal-account"
          />
          <FormMessage />
        </FormItem>
      )}
    />
  );
}
