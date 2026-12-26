import type { PayrollEmployee } from "./payrollContracts";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { NumericInput } from "@/components/ui/numeric-input";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { useCurrencyContext } from "@/contexts/CurrencyContext";
import { BulkBonusDialog } from "./BulkBonusDialog";
import { LabelledInput } from "@/components/ui/labelled-input";
import type { BulkDialogsProps } from "./BulkDialogsTypes";
import { BulkDialogsContent } from "./BulkDialogsContent";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { payrollCatalog } from "@/i18n/catalog/payroll";
export type { BulkDialogsProps } from "./BulkDialogsTypes";

/** Headings with the select-all box of the bulk deposit list. */
function BulkDepositEmployeesHeader({
  employeeStaff,
  bulkDepositSelections,
  handleSelectAllEmployees,
}: {
  employeeStaff: PayrollEmployee[];
  bulkDepositSelections: Record<number, boolean>;
  handleSelectAllEmployees: (checked: boolean | "indeterminate") => void;
}) {
  const { t } = useModuleTranslation(payrollCatalog);
  return (
    <TableHeader className="sticky top-0 bg-background">
      <TableRow>
        <TableHead className="w-10">
          <Checkbox
            checked={employeeStaff.length > 0 && employeeStaff.every((emp) => bulkDepositSelections[emp.id])}
            onCheckedChange={handleSelectAllEmployees}
            aria-label={t("payroll.selectAll")}
            data-testid="checkbox-select-all-employees"
          />
        </TableHead>
        <TableHead>{t("payroll.employee2")}</TableHead>
        <TableHead className="text-end">{t("payroll.monthlySalary")}</TableHead>
        <TableHead className="text-end min-w-[150px]">{t("payroll.depositAmount")}</TableHead>
        <TableHead className="text-end">{t("payroll.currentBalance")}</TableHead>
      </TableRow>
    </TableHeader>
  );
}

export function BulkDialogs({
  deposit,
  withdrawal,
  bonus,
  employeeStaff,
  cashAccounts,
  bankAccounts,
  locations,
  allCompanyLocations,
}: BulkDialogsProps) {
  const { t, tNode } = useModuleTranslation(payrollCatalog);
  const {
    bulkDepositDialogOpen,
    setBulkDepositDialogOpen,
    bulkDepositDate,
    setBulkDepositDate,
    bulkDepositNotes,
    setBulkDepositNotes,
    bulkDepositSelections,
    bulkDepositAmounts,
    setBulkDepositAmounts,
    handleSelectAllEmployees,
    handleToggleEmployeeDeposit,
    bulkDepositTotal,
    validSelectedEmployees,
    bulkDepositMutation,
  } = deposit;
  const { formatAmount } = useCurrencyContext();

  return (
    <>
      {/* Bulk Deposit Dialog */}
      <Dialog open={bulkDepositDialogOpen} onOpenChange={setBulkDepositDialogOpen}>
        <DialogContent
          className="max-w-4xl w-[95vw] max-h-[85vh] overflow-hidden flex flex-col"
          data-testid="dialog-bulk-deposit"
        >
          <DialogHeader>
            <DialogTitle>{t("payroll.bulkSalaryDeposit")}</DialogTitle>
            <DialogDescription>{t("payroll.selectEmployeesThenEdit")}</DialogDescription>
          </DialogHeader>

          <div className="space-y-4 flex-1 overflow-hidden flex flex-col">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <LabelledInput
                label={t("payroll.depositDate")}
                type="date"
                value={bulkDepositDate}
                onChange={(e) => setBulkDepositDate(e.target.value)}
                data-testid="input-bulk-deposit-date"
              />
              <LabelledInput
                label={t("payroll.notesOptional2")}
                placeholder={t("payroll.eGNovember2025")}
                value={bulkDepositNotes}
                onChange={(e) => setBulkDepositNotes(e.target.value)}
                data-testid="input-bulk-deposit-notes"
              />
            </div>

            <div className="border rounded-md flex-1 overflow-hidden">
              <div className="max-h-[360px] overflow-y-auto max-sm:max-h-none max-sm:overflow-visible">
                <Table mobileLayout="cards">
                  <BulkDepositEmployeesHeader
                    employeeStaff={employeeStaff}
                    bulkDepositSelections={bulkDepositSelections}
                    handleSelectAllEmployees={handleSelectAllEmployees}
                  />
                  <TableBody>
                    {employeeStaff.map((emp) => {
                      const salary = parseFloat(emp.monthlySalary || "0");
                      const hasValidSalary = !isNaN(salary) && salary > 0;
                      return (
                        <TableRow
                          key={emp.id}
                          className={bulkDepositSelections[emp.id] ? "bg-muted/40" : ""}
                          onClick={() => handleToggleEmployeeDeposit(emp.id)}
                          style={{ cursor: "pointer" }}
                        >
                          <TableCell>
                            <Checkbox
                              checked={bulkDepositSelections[emp.id] || false}
                              onClick={(event) => event.stopPropagation()}
                              onCheckedChange={() => handleToggleEmployeeDeposit(emp.id)}
                              aria-label={t("payroll.select", {
                                firstName: String(emp.firstName),
                                lastName: String(emp.lastName),
                              })}
                              data-testid={`checkbox-deposit-employee-${emp.id}`}
                            />
                          </TableCell>
                          <TableCell>
                            <div className="font-medium">
                              {emp.firstName} {emp.lastName}
                            </div>
                            {emp.code && <div className="text-xs text-muted-foreground">{emp.code}</div>}
                            {!hasValidSalary && (
                              <div className="text-xs text-muted-foreground">{t("payroll.noDefaultSalarySet")}</div>
                            )}
                          </TableCell>
                          <TableCell className="text-end font-mono">{formatAmount(salary)}</TableCell>
                          <TableCell className="text-end">
                            <NumericInput
                              min="0"
                              step="0.01"
                              inputMode="decimal"
                              value={bulkDepositAmounts[emp.id] ?? emp.monthlySalary ?? ""}
                              disabled={!bulkDepositSelections[emp.id]}
                              onClick={(event) => event.stopPropagation()}
                              onChange={(event) =>
                                setBulkDepositAmounts((previous) => ({
                                  ...previous,
                                  [emp.id]: event.target.value,
                                }))
                              }
                              className="ms-auto h-8 w-32 text-end font-mono"
                              aria-label={t("payroll.depositAmountFor", {
                                firstName: String(emp.firstName),
                                lastName: String(emp.lastName),
                              })}
                              data-testid={`input-bulk-deposit-amount-${emp.id}`}
                            />
                          </TableCell>
                          <TableCell className="text-end font-mono text-muted-foreground">
                            {formatAmount(parseFloat(emp.calculatedBalance || "0"))}
                          </TableCell>
                        </TableRow>
                      );
                    })}
                  </TableBody>
                </Table>
              </div>
            </div>

            <div className="shrink-0 flex flex-col sm:flex-row sm:items-center justify-between gap-2 pt-2 border-t">
              <div className="text-sm">
                <span className="text-muted-foreground">{t("payroll.totalDeposit")} </span>
                <span className="font-semibold font-mono">{formatAmount(bulkDepositTotal)}</span>
                <span className="text-muted-foreground ms-2">
                  {tNode("payroll.employees2", { count: validSelectedEmployees.length })}
                </span>
              </div>
              <div className="flex gap-2">
                <Button
                  variant="outline"
                  onClick={() => setBulkDepositDialogOpen(false)}
                  data-testid="button-cancel-bulk-deposit"
                >
                  {t("payroll.cancel")}
                </Button>
                <Button
                  onClick={() => bulkDepositMutation.mutate()}
                  disabled={bulkDepositMutation.isPending || validSelectedEmployees.length === 0}
                  data-testid="button-confirm-bulk-deposit"
                >
                  {bulkDepositMutation.isPending
                    ? t("payroll.processing")
                    : t("payroll.depositEmployees", {
                        count: validSelectedEmployees.length,
                        count2: String(validSelectedEmployees.length),
                      })}
                </Button>
              </div>
            </div>
          </div>
        </DialogContent>
      </Dialog>

      {/* Bulk Withdrawal Dialog */}
      <BulkDialogsContent
        withdrawal={withdrawal}
        bankAccounts={bankAccounts}
        cashAccounts={cashAccounts}
        employeeStaff={employeeStaff}
        formatAmount={formatAmount}
      />

      {/* Bulk Bonus Dialog */}
      <BulkBonusDialog
        bonus={bonus}
        formatAmount={formatAmount}
        locations={locations}
        allCompanyLocations={allCompanyLocations}
        employeeStaff={employeeStaff}
      />
    </>
  );
}
