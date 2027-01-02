// Extracted from ./EmployeesTab.tsx
import { avatarColor as avatarColorOf, initials as initialsOf } from "@/lib/avatars";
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
import { EMPLOYEE_GRID, EmployeeFigures, EmployeesTotalsRow } from "./EmployeeFigures";
import { useCurrencyContext } from "@/contexts/CurrencyContext";
import type { EmployeeActions, EmployeesTabProps } from "./EmployeesTabTypes";
import type { PayrollEmployee } from "./payrollContracts";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { payrollCatalog } from "@/i18n/catalog/payroll";

/** Button that opens the actions of one employee. */
function EmployeeActionsTrigger({ employee }: { employee: PayrollEmployee }) {
  const { t } = useModuleTranslation(payrollCatalog);
  return (
    <DropdownMenuTrigger asChild>
      <Button size="sm" variant="outline" data-testid={`button-actions-${employee.id}`}>
        {t("payroll.actions")} <ChevronDown className="ms-1 h-3.5 w-3.5" />
      </Button>
    </DropdownMenuTrigger>
  );
}

/** Column headings of the employees list. */
function EmployeesTableHeading() {
  const { t } = useModuleTranslation(payrollCatalog);
  return (
    <div
      className={`hidden items-center gap-3 bg-primary px-5 py-2.5 text-xs font-medium text-primary-foreground sm:grid ${EMPLOYEE_GRID}`}
    >
      <div>{t("payroll.employee2")}</div>
      <div>{t("payroll.department")}</div>
      <div className="text-end">{t("payroll.salary")}</div>
      <div className="text-end">{t("payroll.deposits")}</div>
      <div className="text-end">{t("payroll.withdrawals")}</div>
      <div className="text-end">{t("payroll.balance")}</div>
      <div>{t("payroll.status")}</div>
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
      <div className="sm:min-w-[1120px]">
        <EmployeesTableHeading />

        {filteredEmployeeStaff.map((employee) => {
          const initials = initialsOf(`${employee.firstName} ${employee.lastName}`);
          const avatarColor = avatarColorOf(`${employee.firstName}${employee.lastName}`);

          return (
            <div
              key={employee.id}
              className={`grid grid-cols-2 items-center gap-3 border-b px-4 py-3 transition-colors last:border-b-0 hover:bg-muted/25 sm:px-5 ${EMPLOYEE_GRID}`}
              data-testid={`card-employee-${employee.id}`}
            >
              <div className="col-span-2 flex min-w-0 items-center gap-3 sm:col-span-1">
                <Avatar className="h-9 w-9 shrink-0">
                  <AvatarFallback className={`text-xs font-bold ${avatarColor}`}>{initials}</AvatarFallback>
                </Avatar>
                <div className="min-w-0">
                  <button
                    onClick={() => actions.openStatement(employee)}
                    className="block max-w-full truncate text-start font-semibold hover:underline"
                    data-testid={`link-employee-statement-${employee.id}`}
                  >
                    {employee.firstName} {employee.lastName}
                  </button>
                  {employee.code && <p className="mt-0.5 truncate text-xs text-muted-foreground">{employee.code}</p>}
                </div>
              </div>
              <EmployeeFigures employee={employee} formatAmount={formatAmount} />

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
        <EmployeesTotalsRow employees={filteredEmployeeStaff} formatAmount={formatAmount} />
      </div>
    </div>
  );
}
