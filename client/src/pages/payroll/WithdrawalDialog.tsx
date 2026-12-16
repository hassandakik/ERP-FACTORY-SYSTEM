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
  const fx = usePayrollPaymentCurrency(form.watch("date"), open);
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent data-testid="dialog-withdrawal">
        <DialogHeader>
          <DialogTitle>Withdraw Salary</DialogTitle>
          <DialogDescription>
            Withdraw from {selectedEmployee?.firstName} {selectedEmployee?.lastName}'s balance:{" "}
            {selectedEmployee?.currentBalance}
          </DialogDescription>
        </DialogHeader>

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
                  <FormLabel>Amount ({fx.currency})</FormLabel>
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
                  <FormLabel>Payment From</FormLabel>
                  <Select onValueChange={field.onChange} value={field.value}>
                    <FormControl>
                      <SelectTrigger data-testid="select-withdrawal-account-type">
                        <SelectValue placeholder="Select account type" />
                      </SelectTrigger>
                    </FormControl>
                    <SelectContent>
                      <SelectItem value="bank">Bank Account</SelectItem>
                      <SelectItem value="cash">Cash Account</SelectItem>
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
                  <FormLabel>Date</FormLabel>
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
                  <FormLabel>Notes (Optional)</FormLabel>
                  <FormControl>
                    <Textarea placeholder="Additional notes..." {...field} data-testid="input-withdrawal-notes" />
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
                Cancel
              </Button>
              <Button type="submit" disabled={mutation.isPending || fx.blocked} data-testid="button-submit-withdrawal">
                {mutation.isPending ? "Processing..." : "Withdraw"}
              </Button>
            </div>
          </form>
        </Form>
      </DialogContent>
    </Dialog>
  );
}

function WithdrawalAccountField({
  form,
  cashAccounts,
  bankAccounts,
  bankAccountsLoading,
}: Pick<WithdrawalDialogProps, "form" | "cashAccounts" | "bankAccounts" | "bankAccountsLoading">) {
  return (
    <FormField
      control={form.control}
      name="paymentAccountId"
      render={({ field }) => (
        <FormItem>
          <FormLabel>{form.watch("paymentAccountType") === "cash" ? "Cash Account" : "Bank Account"}</FormLabel>
          <UnifiedAccountPicker
            options={(form.watch("paymentAccountType") === "cash" ? cashAccounts : (bankAccounts ?? [])).flatMap(
              (account) => (account.name?.trim() ? [{ value: String(account.id), name: account.name }] : [])
            )}
            value={field.value}
            onChange={field.onChange}
            placeholder={
              bankAccountsLoading && form.watch("paymentAccountType") !== "cash"
                ? "Loading bank accounts..."
                : "Select account"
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
