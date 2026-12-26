import { usePayrollPaymentCurrency, PayrollCurrencyControl } from "./PayrollCurrencyControl";
import { UnifiedAccountPicker } from "@/components/accounts/UnifiedAccountPicker";
// Extracted from ./BulkDialogs.tsx
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { NumericInput } from "@/components/ui/numeric-input";
import { Label } from "@/components/ui/label";
import { Button } from "@/components/ui/button";
import { useCurrencyContext } from "@/contexts/CurrencyContext";
import { LabelledInput } from "@/components/ui/labelled-input";
import type { BulkDialogsProps } from "./BulkDialogsTypes";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { payrollCatalog } from "@/i18n/catalog/payroll";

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
    <Dialog open={bulkWithdrawalDialogOpen} onOpenChange={setBulkWithdrawalDialogOpen}>
      <DialogContent
        className="max-w-4xl w-[95vw] max-h-[85vh] overflow-hidden flex flex-col"
        data-testid="dialog-bulk-withdrawal"
      >
        <DialogHeader>
          <DialogTitle>{t("payroll.bulkWithdrawal")}</DialogTitle>
          <DialogDescription>{t("payroll.enterWithdrawal")}</DialogDescription>
        </DialogHeader>

        <div className="space-y-4 flex-1 overflow-hidden flex flex-col">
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
                    name: String(account.accountName ?? account.name ?? account.bankName ?? "Unnamed account"),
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

          <div className="border rounded-md flex-1 overflow-hidden">
            <div className="max-h-[400px] overflow-y-auto max-sm:max-h-none max-sm:overflow-visible">
              <Table mobileLayout="cards">
                <EmployeeLabelTableHeader fx={fx} />
                <TableBody>
                  {employeeStaff.map((emp) => (
                    <TableRow key={emp.id}>
                      <TableCell>
                        {emp.firstName} {emp.lastName}
                      </TableCell>
                      <TableCell className="text-end font-mono">
                        {formatAmount(parseFloat(emp.calculatedBalance || "0"))}
                      </TableCell>
                      <TableCell className="text-end">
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
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          </div>

          <div className="shrink-0 flex flex-col sm:flex-row sm:items-center justify-between gap-2 pt-2 border-t">
            <div className="text-sm">
              <span className="text-muted-foreground">{t("payroll.totalWithdrawal")} </span>
              <span className="font-semibold font-mono">
                {total.toFixed(2)} {fx.currency}
              </span>
              <span className="text-muted-foreground ms-2">
                ({Object.values(bulkWithdrawalAmounts).filter((amt) => parseFloat(amt) > 0).length}{" "}
                {t("payroll.employees")}
              </span>
            </div>
            <div className="flex gap-2">
              <Button
                variant="outline"
                onClick={() => setBulkWithdrawalDialogOpen(false)}
                data-testid="button-cancel-bulk-withdrawal"
              >
                {t("payroll.cancel")}
              </Button>
              <Button
                onClick={() => bulkWithdrawalMutation.mutate(fx.payload)}
                disabled={
                  bulkWithdrawalMutation.isPending ||
                  fx.blocked ||
                  Object.values(bulkWithdrawalAmounts).filter((amt) => parseFloat(amt) > 0).length === 0 ||
                  !bulkWithdrawalAccountId
                }
                data-testid="button-confirm-bulk-withdrawal"
              >
                {bulkWithdrawalMutation.isPending ? t("payroll.processing") : t("payroll.processWithdrawals")}
              </Button>
            </div>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}

function EmployeeLabelTableHeader({ fx }: { fx: ReturnType<typeof usePayrollPaymentCurrency> }) {
  const { t, tNode } = useModuleTranslation(payrollCatalog);
  return (
    <TableHeader className="sticky top-0 bg-background">
      <TableRow>
        <TableHead>{t("payroll.employeeLabel")}</TableHead>
        <TableHead className="text-end">{t("payroll.balance")}</TableHead>
        <TableHead className="text-end w-40">{tNode("payroll.withdrawalAmount", { currency: fx.currency })}</TableHead>
      </TableRow>
    </TableHeader>
  );
}
