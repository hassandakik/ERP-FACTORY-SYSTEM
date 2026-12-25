import Decimal from "decimal.js";
import { usePayrollPaymentCurrency, PayrollCurrencyControl } from "./PayrollCurrencyControl";
import { UnifiedAccountPicker } from "@/components/accounts/UnifiedAccountPicker";
import type { UseFormReturn } from "react-hook-form";
import type { Employee } from "@shared/schema";
import type { PayrollMutation, SelectedWorkerPayment } from "./payrollContracts";
import type { AccountOption } from "./payrollTypes";
import type { BulkPaymentFormData } from "./payrollSchemas";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Form, FormControl, FormField, FormItem, FormLabel, FormMessage } from "@/components/ui/form";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Button } from "@/components/ui/button";
import { useCurrencyContext } from "@/contexts/CurrencyContext";
import { voidAsync } from "@/lib/voidAsync";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { payrollCatalog } from "@/i18n/catalog/payroll";

export interface BulkPaymentDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  selectedPayments: SelectedWorkerPayment[];
  totalAmount: number;
  workerStaff: Employee[];
  form: UseFormReturn<BulkPaymentFormData>;
  mutation: PayrollMutation<BulkPaymentFormData>;
  cashAccounts: AccountOption[];
  bankAccounts: AccountOption[];
  bankAccountsLoading: boolean;
}

export function BulkPaymentDialog({
  open,
  onOpenChange,
  selectedPayments,
  totalAmount,
  workerStaff,
  form,
  mutation,
  cashAccounts,
  bankAccounts,
  bankAccountsLoading,
}: BulkPaymentDialogProps) {
  const { t, tNode } = useModuleTranslation(payrollCatalog);
  const fx = usePayrollPaymentCurrency(form.watch("date"), open);
  const hasNative = selectedPayments.some((p) => p.nativeSalary != null);
  const missingSalaryRate = hasNative && fx.rate == null;
  const nativeInput = hasNative && fx.currency === "ZMW" && fx.rate != null;
  const amountFor = (payment: (typeof selectedPayments)[number]) => {
    if (payment.nativeSalary != null && fx.rate != null)
      return nativeInput
        ? new Decimal(payment.nativeSalary)
        : new Decimal(payment.nativeSalary).div(fx.rate).toDecimalPlaces(2);
    const base = new Decimal(payment.amount || "0");
    return nativeInput && fx.rate != null ? base.times(fx.rate).toDecimalPlaces(2) : base;
  };
  const displayTotal = hasNative
    ? selectedPayments.reduce((sum, p) => sum.plus(amountFor(p)), new Decimal(0)).toNumber()
    : totalAmount;
  const displayCurrency = nativeInput ? "ZMW" : "USD";
  const { formatTransactionAmount } = useCurrencyContext();

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent data-testid="dialog-bulk-payment" className="max-w-4xl w-[95vw]">
        <DialogHeader>
          <DialogTitle>{t("payroll.processBulkPayment")}</DialogTitle>
          <DialogDescription>
            {tNode("payroll.payWorkersTotal", {
              count: selectedPayments.length,
              displayTotal: formatTransactionAmount(displayTotal, displayCurrency),
            })}
          </DialogDescription>
        </DialogHeader>

        <BulkPaymentSummary
          selectedPayments={selectedPayments}
          workerStaff={workerStaff}
          amountFor={amountFor}
          displayTotal={displayTotal}
          displayCurrency={displayCurrency}
        />

        <Form {...form}>
          <form
            noValidate
            onSubmit={voidAsync(
              form.handleSubmit((data) => {
                if (!fx.blocked && !missingSalaryRate) mutation.mutate({ ...data, ...fx.payload });
              })
            )}
            className="space-y-4"
          >
            <PayrollCurrencyControl fx={fx} amount={displayTotal} input={nativeInput ? "native" : "usd"} />
            {missingSalaryRate && <p className="text-sm text-destructive">{t("payroll.approvedExchangeRate")}</p>}
            <BulkPaymentAccountFields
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
                  <FormLabel>{t("payroll.paymentDate")}</FormLabel>
                  <FormControl>
                    <Input type="date" {...field} data-testid="input-bulk-date" />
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
                    <Textarea placeholder={t("payroll.additionalNotes")} {...field} data-testid="input-bulk-notes" />
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />

            <div className="flex justify-end gap-2">
              <CancelButton onOpenChange={onOpenChange} />
              <Button
                type="submit"
                disabled={mutation.isPending || fx.blocked || missingSalaryRate}
                data-testid="button-submit-bulk"
              >
                {mutation.isPending
                  ? t("payroll.processing")
                  : t("payroll.payWorkers", { count: String(selectedPayments.length) })}
              </Button>
            </div>
          </form>
        </Form>
      </DialogContent>
    </Dialog>
  );
}

function CancelButton({ onOpenChange }: { onOpenChange: BulkPaymentDialogProps["onOpenChange"] }) {
  const { t } = useModuleTranslation(payrollCatalog);
  return (
    <Button type="button" variant="outline" onClick={() => onOpenChange(false)} data-testid="button-cancel-bulk">
      {t("payroll.cancel")}
    </Button>
  );
}

function BulkPaymentAccountFields({
  form,
  cashAccounts,
  bankAccounts,
  bankAccountsLoading,
}: Pick<BulkPaymentDialogProps, "form" | "cashAccounts" | "bankAccounts" | "bankAccountsLoading">) {
  const { t } = useModuleTranslation(payrollCatalog);
  return (
    <>
      <FormField
        control={form.control}
        name="paymentAccountType"
        render={({ field }) => (
          <FormItem>
            <FormLabel>{t("payroll.payment")}</FormLabel>
            <Select onValueChange={field.onChange} value={field.value}>
              <FormControl>
                <SelectTrigger data-testid="select-bulk-account-type">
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
              testId="select-bulk-account"
            />
            <FormMessage />
          </FormItem>
        )}
      />
    </>
  );
}

function BulkPaymentSummary({
  selectedPayments,
  workerStaff,
  amountFor,
  displayTotal,
  displayCurrency,
}: {
  selectedPayments: SelectedWorkerPayment[];
  workerStaff: Employee[];
  amountFor: (payment: SelectedWorkerPayment) => Decimal;
  displayTotal: number;
  displayCurrency: string;
}) {
  const { t } = useModuleTranslation(payrollCatalog);
  const { formatTransactionAmount } = useCurrencyContext();
  return (
    <div className="border rounded-md p-4 mb-4 bg-muted/30 max-h-60 overflow-y-auto">
      <h4 className="font-semibold mb-3">{t("payroll.paymentSummary")}</h4>
      <div className="space-y-2">
        {selectedPayments.map((payment) => {
          const worker = workerStaff.find((w) => w.id === payment.workerId);
          return (
            <div key={payment.workerId} className="flex justify-between text-sm">
              <span>
                {worker?.firstName} {worker?.lastName} ({worker?.code})
              </span>
              <span className="font-mono">
                {formatTransactionAmount(amountFor(payment).toFixed(2), displayCurrency)}
              </span>
            </div>
          );
        })}
        <div className="pt-2 border-t mt-3 flex justify-between font-semibold">
          <span>{t("payroll.totalLabel")}</span>
          <span className="font-mono">{formatTransactionAmount(displayTotal, displayCurrency)}</span>
        </div>
      </div>
    </div>
  );
}
