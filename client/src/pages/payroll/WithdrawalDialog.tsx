import { usePayrollPaymentCurrency, PayrollCurrencyControl } from "./PayrollCurrencyControl";
import { UnifiedAccountPicker } from "@/components/accounts/UnifiedAccountPicker";
import type { UseFormReturn } from "react-hook-form";
import type { Employee } from "@shared/schema";
import type { PayrollMutation } from "./payrollContracts";
import type { AccountOption } from "./payrollTypes";
import type { WithdrawalFormData } from "./payrollSchemas";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Form, FormControl, FormField, FormItem, FormLabel, FormMessage } from "@/components/ui/form";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Input } from "@/components/ui/input";
import { NumericInput } from "@/components/ui/numeric-input";
import { Textarea } from "@/components/ui/textarea";
import { Button } from "@/components/ui/button";
import { voidAsync } from "@/lib/voidAsync";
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
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent data-testid="dialog-withdrawal">
        <WithdrawSalaryDialogHeader selectedEmployee={selectedEmployee} />

        <Form {...form}>
          <form
            noValidate
            onSubmit={voidAsync(
              form.handleSubmit((data) => {
                if (!fx.blocked) mutation.mutate({ ...data, ...fx.payload });
              })
            )}
            className="space-y-4"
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
                    <Textarea
                      placeholder={t("payroll.additionalNotes")}
                      {...field}
                      data-testid="input-withdrawal-notes"
                    />
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />

            <div className="flex justify-end gap-2">
              <Button
                type="button"
                variant="outline"
                onClick={() => onOpenChange(false)}
                data-testid="button-cancel-withdrawal"
              >
                {t("payroll.cancel")}
              </Button>
              <Button type="submit" disabled={mutation.isPending || fx.blocked} data-testid="button-submit-withdrawal">
                {mutation.isPending ? t("payroll.processing") : t("payroll.withdraw")}
              </Button>
            </div>
          </form>
        </Form>
      </DialogContent>
    </Dialog>
  );
}

function WithdrawSalaryDialogHeader({
  selectedEmployee,
}: {
  selectedEmployee: WithdrawalDialogProps["selectedEmployee"];
}) {
  const { t, tNode } = useModuleTranslation(payrollCatalog);
  return (
    <DialogHeader>
      <DialogTitle>{t("payroll.withdrawSalary")}</DialogTitle>
      <DialogDescription>
        {tNode("payroll.withdrawSBalance", {
          firstName: selectedEmployee?.firstName,
          lastName: selectedEmployee?.lastName,
          currentBalance: selectedEmployee?.currentBalance,
        })}
      </DialogDescription>
    </DialogHeader>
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
