import type { PayrollEmployee } from "./payrollContracts";
import type { Dispatch, SetStateAction } from "react";
import { DataTable } from "@/components/ui/data-table";
import { usePayrollPaymentCurrency, PayrollCurrencyControl } from "./PayrollCurrencyControl";
import { UnifiedAccountPicker } from "@/components/accounts/UnifiedAccountPicker";
// Extracted from ./BulkDialogs.tsx
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { NumericInput } from "@/components/ui/numeric-input";
import { Label } from "@/components/ui/label";
import { FormDialog } from "@/components/form-dialog/FormDialog";
import { useCurrencyContext } from "@/contexts/CurrencyContext";
import { LabelledInput } from "@/components/ui/labelled-input";
import type { BulkDialogsProps } from "./BulkDialogsTypes";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { payrollCatalog, payrollText } from "@/i18n/catalog/payroll";

/** One withdrawal amount per employee. */
function BulkWithdrawalAmounts({
  formatAmount,
  fx,
  bulkWithdrawalAmounts,
  setBulkWithdrawalAmounts,
  employeeStaff,
}: {
  formatAmount: (amount: number) => string;
  fx: ReturnType<typeof usePayrollPaymentCurrency>;
  bulkWithdrawalAmounts: Record<number, string>;
  setBulkWithdrawalAmounts: Dispatch<SetStateAction<Record<number, string>>>;
  employeeStaff: PayrollEmployee[];
}) {
  const { t } = useModuleTranslation(payrollCatalog);
  return (
    <DataTable
      columns={[
        {
          id: "employee",
          header: t("payroll.employeeLabel"),
          cell: (emp) => (
            <>
              {emp.firstName} {emp.lastName}
            </>
          ),
        },
        {
          id: "balance",
          header: t("payroll.balance"),
          numeric: true,
          className: "font-mono",
          cell: (emp) => formatAmount(parseFloat(emp.calculatedBalance || "0")),
        },
        {
          id: "amount",
          header: t("payroll.withdrawalAmount", { currency: fx.currency }),
          align: "end",
          width: "10rem",
          cell: (emp) => (
            <NumericInput
              step="0.01"
              min="0"
              placeholder="0.00"
              className="text-end font-mono w-32 ms-auto"
              value={bulkWithdrawalAmounts[emp.id] || ""}
              onChange={(e) => setBulkWithdrawalAmounts((prev) => ({ ...prev, [emp.id]: e.target.value }))}
              aria-label={t("payroll.withdrawalAmountFor", {
                firstName: String(emp.firstName),
                lastName: String(emp.lastName),
              })}
              data-testid={`input-withdrawal-${emp.id}`}
            />
          ),
        },
      ]}
      rows={employeeStaff}
      rowKey={(emp) => emp.id}
    />
  );
}

export function BulkDialogsContent({
  withdrawal,
  bankAccounts,
  cashAccounts,
  employeeStaff,
  formatAmount,
}: Pick<BulkDialogsProps, "withdrawal" | "bankAccounts" | "cashAccounts" | "employeeStaff"> &
  Pick<ReturnType<typeof useCurrencyContext>, "formatAmount">) {
  const { t } = useModuleTranslation(payrollCatalog);
  const {
    bulkWithdrawalAccountId,
    bulkWithdrawalAccountType,
    bulkWithdrawalAmounts,
    bulkWithdrawalDate,
    bulkWithdrawalDialogOpen,
    bulkWithdrawalForm,
    bulkWithdrawalMutation,
    bulkWithdrawalNotes,
    setBulkWithdrawalAccountId,
    setBulkWithdrawalAccountType,
    setBulkWithdrawalAmounts,
    setBulkWithdrawalDate,
    setBulkWithdrawalDialogOpen,
    setBulkWithdrawalNotes,
  } = withdrawal;
  const fx = usePayrollPaymentCurrency(bulkWithdrawalDate, bulkWithdrawalDialogOpen);
  const total = Object.values(bulkWithdrawalAmounts).reduce((sum, amt) => sum + (parseFloat(amt) || 0), 0);
  return (
    <FormDialog
      open={bulkWithdrawalDialogOpen}
      onOpenChange={setBulkWithdrawalDialogOpen}
      title={t("payroll.bulkWithdrawal")}
      description={t("payroll.enterWithdrawal")}
      contentTestId="dialog-bulk-withdrawal"
      form={bulkWithdrawalForm}
      resetValues={() => bulkWithdrawalForm.getValues()}
      contentClassName="max-w-4xl w-[95vw] max-h-[85vh] overflow-y-auto"
      onSubmit={() => bulkWithdrawalMutation.mutateAsync(fx.payload)}
      otherErrors="caller"
      submitKey="none"
      pending={bulkWithdrawalMutation.isPending}
      submit={{
        disabled:
          fx.blocked ||
          Object.values(bulkWithdrawalAmounts).filter((amt) => parseFloat(amt) > 0).length === 0 ||
          !bulkWithdrawalAccountId,
        label: t("payroll.processWithdrawals"),
        pendingLabel: t("payroll.processing"),
        testId: "button-confirm-bulk-withdrawal",
      }}
      cancel={{ label: t("payroll.cancel"), testId: "button-cancel-bulk-withdrawal" }}
    >
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <LabelledInput
          label={t("payroll.withdrawalDate")}
          type="date"
          value={bulkWithdrawalDate}
          onChange={(e) => setBulkWithdrawalDate(e.target.value)}
          data-testid="input-bulk-withdrawal-date"
        />
        <div className="space-y-2">
          <Label>{t("payroll.accountType")}</Label>
          <Select
            value={bulkWithdrawalAccountType}
            onValueChange={(val) => {
              if (val === "cash" || val === "bank") {
                setBulkWithdrawalAccountType(val);
                setBulkWithdrawalAccountId("");
              }
            }}
          >
            <SelectTrigger aria-label={t("payroll.accountType")} data-testid="select-withdrawal-account-type">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="cash">{t("payroll.cashAccount")}</SelectItem>
              <SelectItem value="bank">{t("payroll.bankAccount")}</SelectItem>
            </SelectContent>
          </Select>
        </div>
        <div className="space-y-2">
          <Label>{t("payroll.paymentAccount")}</Label>
          <UnifiedAccountPicker
            options={(bulkWithdrawalAccountType === "cash" ? (cashAccounts ?? []) : (bankAccounts ?? [])).map(
              (account) => ({
                value: String(account.id),
                name: String(
                  account.accountName ?? account.name ?? account.bankName ?? payrollText("payroll.unnamedAccount")
                ),
              })
            )}
            value={bulkWithdrawalAccountId}
            onChange={setBulkWithdrawalAccountId}
            placeholder={t("payroll.selectAccount")}
            testId="select-withdrawal-account"
          />
        </div>
      </div>

      <PayrollCurrencyControl fx={fx} amount={total} input="native" />
      <LabelledInput
        label={t("payroll.notesOptionalLabel")}
        placeholder={t("payroll.eGNovember2025Withdrawal")}
        value={bulkWithdrawalNotes}
        onChange={(e) => setBulkWithdrawalNotes(e.target.value)}
        data-testid="input-bulk-withdrawal-notes"
      />

      <div className="border rounded-md overflow-hidden">
        <div className="max-h-[400px] overflow-y-auto max-sm:max-h-none max-sm:overflow-visible">
          <BulkWithdrawalAmounts
            formatAmount={formatAmount}
            fx={fx}
            bulkWithdrawalAmounts={bulkWithdrawalAmounts}
            setBulkWithdrawalAmounts={setBulkWithdrawalAmounts}
            employeeStaff={employeeStaff}
          />
        </div>
      </div>

      <div className="pt-2 border-t">
        <div className="text-sm">
          <span className="text-muted-foreground">{t("payroll.totalWithdrawal")} </span>
          <span className="font-semibold font-mono">
            {total.toFixed(2)} {fx.currency}
          </span>
          <span className="text-muted-foreground ms-2">
            {t("payroll.employeeCount", {
              count: Object.values(bulkWithdrawalAmounts).filter((amt) => parseFloat(amt) > 0).length,
            })}
          </span>
        </div>
      </div>
    </FormDialog>
  );
}
