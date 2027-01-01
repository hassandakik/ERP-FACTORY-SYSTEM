import Decimal from "decimal.js";
import { usePayrollPaymentCurrency, PayrollCurrencyControl } from "./PayrollCurrencyControl";
import { UnifiedAccountPicker } from "@/components/accounts/UnifiedAccountPicker";
import type { UseFormReturn } from "react-hook-form";
import type { Employee } from "@shared/schema";
import type { PayrollMutation, SelectedWorkerPayment } from "./payrollContracts";
import type { AccountOption } from "./payrollTypes";
import type { BulkPaymentFormData } from "./payrollSchemas";
import { FormControl, FormField, FormItem, FormLabel, FormMessage } from "@/components/ui/form";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { FormDialog } from "@/components/form-dialog/FormDialog";
import { useCurrencyContext } from "@/contexts/CurrencyContext";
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
    <FormDialog
      open={open}
      onOpenChange={onOpenChange}
      title={t("payroll.processBulkPayment")}
      description={tNode("payroll.payWorkersTotal", {
        count: selectedPayments.length,
        displayTotal: formatTransactionAmount(displayTotal, displayCurrency),
      })}
      contentClassName="max-w-4xl w-[95vw]"
      contentTestId="dialog-bulk-payment"
      form={form}
      resetValues={() => form.getValues()}
      submit={{
        whenInvalid: true,
        disabled: fx.blocked || missingSalaryRate,
        label: t("payroll.payWorkers", { count: String(selectedPayments.length) }),
        pendingLabel: t("payroll.processing"),
        testId: "button-submit-bulk",
      }}
      onSubmit={async (data) => {
        if (!fx.blocked && !missingSalaryRate) await mutation.mutateAsync({ ...data, ...fx.payload });
      }}
      otherErrors="caller"
      submitKey="none"
      pending={mutation.isPending}
      cancel={{ label: t("payroll.cancel"), testId: "button-cancel-bulk" }}
    >
      <BulkPaymentSummary
        selectedPayments={selectedPayments}
        workerStaff={workerStaff}
        amountFor={amountFor}
        displayTotal={displayTotal}
        displayCurrency={displayCurrency}
      />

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
    </FormDialog>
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
    <div className="border rounded-md p-4 bg-muted/30 max-h-60 overflow-y-auto">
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
