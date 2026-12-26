// Extracted from ./EmployeesTab.tsx
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { ChevronDown, TrendingUp, DollarSign, TrendingDown, Pencil, Trash2 } from "lucide-react";
import { ConfirmDialog } from "@/components/ConfirmDialog";
import { NativeSalaryDisplay } from "./NativeSalaryDisplay";
import { useCurrencyContext } from "@/contexts/CurrencyContext";
import { getEmpAvatarColor, getEmpInitials } from "./payrollSchemas";
import type { EmployeeActions, EmployeesTabProps } from "./EmployeesTabTypes";
import type { PayrollEmployee } from "./payrollContracts";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { payrollCatalog } from "@/i18n/catalog/payroll";

/** Button that opens the actions of one employee. */
function EmployeeActionsTrigger({ employee }: { employee: PayrollEmployee }) {
  const { t } = useModuleTranslation(payrollCatalog);
  return (
    <DropdownMenuTrigger asChild>
      <Button size="sm" variant="outline" className="h-8" data-testid={`button-actions-${employee.id}`}>
        {t("payroll.actions")} <ChevronDown className="ms-1 h-3.5 w-3.5" />
      </Button>
    </DropdownMenuTrigger>
  );
}

/** Column headings of the employees list. */
function EmployeesTableHeading() {
  const { t } = useModuleTranslation(payrollCatalog);
  return (
    <div className="hidden grid-cols-[minmax(260px,1.5fr)_130px_150px_140px_140px_150px] items-center gap-3 border-b bg-muted/25 px-5 py-2.5 text-[11px] font-semibold uppercase tracking-wide text-muted-foreground sm:grid">
      <div>{t("payroll.employee2")}</div>
      <div>{t("payroll.salary")}</div>
      <div>{t("payroll.balance")}</div>
      <div>{t("payroll.deposits")}</div>
      <div>{t("payroll.withdrawals")}</div>
      <div className="text-end">{t("payroll.actions")}</div>
    </div>
  );
}

export function EmployeesTabContent({
  canChangeExistingRecords,
  filteredEmployeeStaff,
  formatAmount,
  actions,
}: Pick<EmployeesTabProps, "canChangeExistingRecords"> & {
  filteredEmployeeStaff: PayrollEmployee[];
  actions: Pick<
    EmployeeActions,
    "openStatement" | "openDeposit" | "openBonus" | "openWithdrawal" | "openEditEmployee" | "deleteEmployee"
  >;
} & Pick<ReturnType<typeof useCurrencyContext>, "formatAmount">) {
  const { t } = useModuleTranslation(payrollCatalog);
  return (
    <div className="overflow-x-auto" data-testid="employee-list">
      <div className="sm:min-w-[980px]">
        <EmployeesTableHeading />

        {filteredEmployeeStaff.map((employee) => {
          const balance = parseFloat(employee.calculatedBalance || "0");
          const initials = getEmpInitials(employee.firstName, employee.lastName);
          const avatarColor = getEmpAvatarColor(`${employee.firstName}${employee.lastName}`);

          return (
            <div
              key={employee.id}
              className="grid grid-cols-2 items-center gap-3 border-b px-4 py-3.5 transition-colors last:border-b-0 hover:bg-muted/25 sm:grid-cols-[minmax(260px,1.5fr)_130px_150px_140px_140px_150px] sm:px-5"
              data-testid={`card-employee-${employee.id}`}
            >
              <div className="col-span-2 flex min-w-0 items-center gap-3 sm:col-span-1">
                <Avatar className="h-10 w-10 shrink-0 border">
                  <AvatarFallback className={`text-sm font-bold ${avatarColor}`}>{initials}</AvatarFallback>
                </Avatar>
                <div className="min-w-0">
                  <div className="flex min-w-0 items-center gap-2">
                    <button
                      onClick={() => actions.openStatement(employee)}
                      className="truncate text-start font-semibold hover:underline"
                      data-testid={`link-employee-statement-${employee.id}`}
                    >
                      {employee.firstName} {employee.lastName}
                    </button>
                    <Badge variant={employee.active ? "outline" : "secondary"} className="shrink-0 text-[11px]">
                      {employee.active ? t("payroll.active") : t("payroll.inactive")}
                    </Badge>
                  </div>
                  <p className="mt-0.5 truncate text-xs text-muted-foreground">
                    {[employee.code, employee.department].filter(Boolean).join(" · ") || t("payroll.noDepartment")}
                  </p>
                </div>
              </div>

              <div>
                <p className="text-[11px] font-medium uppercase tracking-wide text-muted-foreground sm:hidden">
                  {t("payroll.salary")}
                </p>
                <p className="font-mono text-sm font-medium">
                  {employee.monthlySalaryZmw != null ? (
                    <NativeSalaryDisplay employee={employee} />
                  ) : (
                    formatAmount(parseFloat(employee.monthlySalary || "0"))
                  )}
                </p>
              </div>
              <div>
                <p className="text-[11px] font-medium uppercase tracking-wide text-muted-foreground sm:hidden">
                  {t("payroll.balance")}
                </p>
                <p
                  className={`font-mono text-sm font-semibold ${balance >= 0 ? "text-success-soft-foreground" : "text-destructive"}`}
                >
                  {formatAmount(balance)}
                </p>
              </div>
              <div>
                <p className="text-[11px] font-medium uppercase tracking-wide text-muted-foreground sm:hidden">
                  {t("payroll.deposits")}
                </p>
                <p className="font-mono text-sm text-muted-foreground">
                  {formatAmount(parseFloat(employee.totalDeposits || "0"))}
                </p>
              </div>
              <div>
                <p className="text-[11px] font-medium uppercase tracking-wide text-muted-foreground sm:hidden">
                  {t("payroll.withdrawals")}
                </p>
                <p className="font-mono text-sm text-muted-foreground">
                  {formatAmount(parseFloat(employee.totalWithdrawals || "0"))}
                </p>
              </div>

              <div className="col-span-2 flex items-center justify-end gap-1 max-sm:border-t max-sm:pt-2 sm:col-span-1">
                {canChangeExistingRecords && (
                  <>
                    <DropdownMenu>
                      <EmployeeActionsTrigger employee={employee} />
                      <DropdownMenuContent align="end">
                        <DropdownMenuItem
                          onClick={() => actions.openDeposit(employee)}
                          data-testid={`button-deposit-${employee.id}`}
                        >
                          <TrendingUp className="me-2 h-4 w-4" /> {t("payroll.deposit")}
                        </DropdownMenuItem>
                        <DropdownMenuItem
                          onClick={() => actions.openBonus(employee)}
                          data-testid={`button-bonus-${employee.id}`}
                        >
                          <DollarSign className="me-2 h-4 w-4" /> {t("payroll.bonus")}
                        </DropdownMenuItem>
                        <DropdownMenuItem
                          onClick={() => actions.openWithdrawal(employee)}
                          data-testid={`button-withdraw-${employee.id}`}
                        >
                          <TrendingDown className="me-2 h-4 w-4" /> {t("payroll.withdraw")}
                        </DropdownMenuItem>
                      </DropdownMenuContent>
                    </DropdownMenu>

                    <Button
                      size="icon"
                      variant="ghost"
                      className="h-8 w-8"
                      onClick={() => {
                        actions.openEditEmployee(employee);
                      }}
                      aria-label={t("payroll.edit", {
                        firstName: String(employee.firstName),
                        lastName: String(employee.lastName),
                      })}
                      data-testid={`button-edit-${employee.id}`}
                    >
                      <Pencil className="h-4 w-4" />
                    </Button>

                    <ConfirmDialog
                      trigger={
                        <Button
                          size="icon"
                          variant="ghost"
                          className="h-8 w-8 text-destructive hover:text-destructive"
                          aria-label={t("payroll.delete2", {
                            firstName: String(employee.firstName),
                            lastName: String(employee.lastName),
                          })}
                          data-testid={`button-delete-${employee.id}`}
                        >
                          <Trash2 className="h-4 w-4" />
                        </Button>
                      }
                      title={t("payroll.deleteEmployee")}
                      description={t("payroll.areYouSureYou", {
                        filter: String([employee.firstName, employee.lastName].filter(Boolean).join(" ")),
                      })}
                      confirmText={t("payroll.delete")}
                      tone="destructive"
                      onConfirm={() => actions.deleteEmployee(employee)}
                    />
                  </>
                )}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
