import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/page-state";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Plus, ChevronDown, ArrowDownCircle, Gift, ArrowUpCircle, Users, UserCheck, WalletCards } from "lucide-react";
import { useCurrencyContext } from "@/contexts/CurrencyContext";
import { SearchField } from "@/components/ui/search-field";
import type { EmployeesTabProps } from "./EmployeesTabTypes";
import { EmployeesTabContent } from "./EmployeesTabContent";
import { API } from "@/lib/api/endpoints";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { payrollCatalog } from "@/i18n/catalog/payroll";

export function EmployeesTab({
  employeeStaff,
  filter,
  employeeGroups,
  pendingBonusCount,
  actions,
  canChangeExistingRecords,
  canCreate,
}: EmployeesTabProps) {
  const { t } = useModuleTranslation(payrollCatalog);
  const { empSearch, setEmpSearch, empStatusFilter, setEmpStatusFilter, filteredEmployeeStaff } = filter;
  const canCreateEmployee = canCreate("POST", API.employees.list.path);
  const canCreateGroup = canCreate("POST", "/api/employee-groups");
  const { formatAmount } = useCurrencyContext();
  const activeCount = employeeStaff.filter((employee) => employee.active).length;
  const monthlyPayroll = employeeStaff
    .filter((employee) => employee.active)
    .reduce((sum, employee) => sum + parseFloat(employee.monthlySalary || "0"), 0);

  return (
    <div className="space-y-4 py-1">
      <div className="grid gap-3 md:grid-cols-3">
        <div className="rounded-xl border bg-card p-4 shadow-xs">
          <div className="flex items-center justify-between gap-3">
            <div>
              <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
                {t("payroll.employeesText")}
              </p>
              <p className="mt-1 text-2xl font-semibold tracking-tight">{employeeStaff.length}</p>
            </div>
            <div className="rounded-lg bg-muted p-2.5 text-muted-foreground">
              <Users className="h-5 w-5" />
            </div>
          </div>
        </div>
        <div className="rounded-xl border bg-card p-4 shadow-xs">
          <div className="flex items-center justify-between gap-3">
            <div>
              <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">{t("payroll.active")}</p>
              <p className="mt-1 text-2xl font-semibold tracking-tight">{activeCount}</p>
            </div>
            <div className="rounded-lg bg-muted p-2.5 text-muted-foreground">
              <UserCheck className="h-5 w-5" />
            </div>
          </div>
        </div>
        <div className="rounded-xl border bg-card p-4 shadow-xs">
          <div className="flex items-center justify-between gap-3">
            <div className="min-w-0">
              <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
                {t("payroll.monthlyPayroll")}
              </p>
              <p className="mt-1 truncate text-2xl font-semibold tracking-tight">{formatAmount(monthlyPayroll)}</p>
            </div>
            <div className="rounded-lg bg-muted p-2.5 text-muted-foreground">
              <WalletCards className="h-5 w-5" />
            </div>
          </div>
        </div>
      </div>

      <div className="rounded-xl border bg-card shadow-xs">
        <div className="flex flex-col gap-3 border-b p-4 lg:flex-row lg:items-center lg:justify-between">
          <SearchField
            placeholder={t("payroll.searchEmployeeName")}
            value={empSearch}
            onValueChange={setEmpSearch}
            wrapperClassName="min-w-0 flex-1 lg:max-w-xl"
            className="h-10 bg-background"
            data-testid="input-employee-search"
          />

          <div className="flex flex-wrap items-center gap-2">
            <div className="inline-flex rounded-lg border bg-muted/40 p-1">
              {(["Active", "Inactive", "All"] as const).map((status) => (
                <Button
                  key={status}
                  size="sm"
                  variant="ghost"
                  className={`h-8 rounded-md px-3 ${
                    empStatusFilter === status ? "bg-background shadow-xs hover:bg-background" : "text-muted-foreground"
                  }`}
                  onClick={() => setEmpStatusFilter(status)}
                  data-testid={`button-emp-filter-${status.toLowerCase()}`}
                >
                  {t(`payroll.${status === "Active" ? "active" : status === "Inactive" ? "inactive" : "all"}`)}
                </Button>
              ))}
            </div>

            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button variant="outline" className="h-10" data-testid="button-employee-groups">
                  <Users className="me-2 h-4 w-4" />
                  {t("payroll.groups")}
                  <ChevronDown className="ms-1.5 h-3.5 w-3.5" />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-56">
                {canCreateGroup && (
                  <DropdownMenuItem onClick={actions.openCreateGroup} data-testid="button-create-employee-group">
                    <Plus className="me-2 h-4 w-4" />
                    {t("payroll.createGroup")}
                  </DropdownMenuItem>
                )}
                {canCreateGroup && employeeGroups.length > 0 && <DropdownMenuSeparator />}
                {employeeGroups.map((group) => (
                  <DropdownMenuItem
                    key={group.id}
                    onClick={() => actions.openGroupMembers(group)}
                    data-testid={`button-manage-employee-group-${group.id}`}
                  >
                    <Users className="me-2 h-4 w-4" />
                    <span className="truncate">{group.name}</span>
                  </DropdownMenuItem>
                ))}
              </DropdownMenuContent>
            </DropdownMenu>

            {canChangeExistingRecords && employeeStaff.length > 0 && (
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <Button variant="outline" className="h-10" data-testid="button-open-payroll-actions">
                    {t("payroll.payrollActions")}
                    {pendingBonusCount > 0 && (
                      <Badge className="ms-2" variant="default">
                        {pendingBonusCount}
                      </Badge>
                    )}
                    <ChevronDown className="ms-1.5 h-3.5 w-3.5" />
                  </Button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end" className="w-52">
                  <DropdownMenuItem onClick={actions.openBulkDeposit} data-testid="button-open-bulk-deposit">
                    <ArrowDownCircle className="me-2 h-4 w-4" /> {t("payroll.bulkDeposit")}
                  </DropdownMenuItem>
                  <DropdownMenuItem onClick={actions.openBulkBonus} data-testid="button-open-bulk-bonus">
                    <Gift className="me-2 h-4 w-4" /> {t("payroll.bulkBonusDeposit")}
                    {pendingBonusCount > 0 && (
                      <Badge className="ms-auto" variant="default">
                        {pendingBonusCount}
                      </Badge>
                    )}
                  </DropdownMenuItem>
                  <DropdownMenuItem onClick={actions.openBulkWithdrawal} data-testid="button-open-bulk-withdrawal">
                    <ArrowUpCircle className="me-2 h-4 w-4" /> {t("payroll.bulkWithdrawal")}
                  </DropdownMenuItem>
                </DropdownMenuContent>
              </DropdownMenu>
            )}

            {canCreateEmployee && (
              <Button className="h-10" onClick={actions.openCreateEmployee} data-testid="button-create-employee">
                <Plus className="me-2 h-4 w-4" />
                {t("payroll.newEmployee")}
              </Button>
            )}
          </div>
        </div>

        {employeeStaff.length === 0 ? (
          <NoEmployeesYetSection />
        ) : filteredEmployeeStaff.length === 0 ? (
          <div className="px-6 py-16 text-center">
            <p className="font-medium">{t("payroll.noMatchingEmployees")}</p>
            <p className="mt-1 text-sm text-muted-foreground">{t("payroll.tryDifferentSearch")}</p>
          </div>
        ) : (
          // Phones: each employee is a card (two figures per row, labelled); sm+ keeps the grid table.
          <EmployeesTabContent
            canChangeExistingRecords={canChangeExistingRecords}
            filteredEmployeeStaff={filteredEmployeeStaff}
            formatAmount={formatAmount}
            actions={actions}
          />
        )}
      </div>
    </div>
  );
}

function NoEmployeesYetSection() {
  const { t } = useModuleTranslation(payrollCatalog);
  return (
    <EmptyState
      icon={Users}
      title={t("payroll.noEmployeesYet")}
      description={t("payroll.createFirstEmployee")}
      className="rounded-none border-0 bg-transparent px-6 py-16"
    />
  );
}
