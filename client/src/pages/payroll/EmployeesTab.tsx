import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/page-state";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Plus, ChevronDown, Clock, Users, UserCheck, WalletCards } from "lucide-react";
import { StatCard } from "@/components/StatCard";
import { SURFACE_CLASS } from "@/components/pageLook";
import { sumRows } from "@/lib/sumRows";
import { useCurrencyContext } from "@/contexts/CurrencyContext";
import { SearchField } from "@/components/ui/search-field";
import type { EmployeesTabProps } from "./EmployeesTabTypes";
import { EmployeesTabContent } from "./EmployeesTabContent";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { payrollCatalog } from "@/i18n/catalog/payroll";

export function EmployeesTab({
  employeeStaff,
  filter,
  employeeGroups,
  actions,
  canChangeExistingRecords,
  canCreate,
}: EmployeesTabProps) {
  const { t } = useModuleTranslation(payrollCatalog);
  const { empSearch, setEmpSearch, empStatusFilter, setEmpStatusFilter, filteredEmployeeStaff } = filter;
  const canCreateGroup = canCreate("POST", "/api/employee-groups");
  const { formatAmount } = useCurrencyContext();
  const activeCount = employeeStaff.filter((employee) => employee.active).length;
  const monthlyPayroll = employeeStaff
    .filter((employee) => employee.active)
    .reduce((sum, employee) => sum + parseFloat(employee.monthlySalary || "0"), 0);

  // What employees have earned and not yet been paid; an overpaid employee does not reduce it.
  const stillToPay = sumRows(employeeStaff, (employee) => Math.max(0, parseFloat(employee.calculatedBalance || "0")));

  return (
    <div className="space-y-4 py-1">
      <div className="grid grid-cols-2 gap-3 xl:grid-cols-4">
        <StatCard filled icon={Users} title={t("payroll.employeesText")} value={employeeStaff.length} />
        <StatCard filled tone="success" icon={UserCheck} title={t("payroll.active")} value={activeCount} />
        <StatCard
          filled
          tone="chart-4"
          icon={WalletCards}
          title={t("payroll.monthlyPayroll")}
          value={formatAmount(monthlyPayroll)}
          hint={t("payroll.activeEmployees")}
        />
        <StatCard
          filled
          tone="warning"
          icon={Clock}
          title={t("payroll.stillToPay")}
          value={formatAmount(stillToPay)}
          hint={t("payroll.owedToEmployees")}
        />
      </div>

      <div className={SURFACE_CLASS}>
        <div className="flex flex-col gap-3 border-b p-4 lg:flex-row lg:items-center lg:justify-between">
          <SearchField
            placeholder={t("payroll.searchEmployeeName")}
            value={empSearch}
            onValueChange={setEmpSearch}
            wrapperClassName="min-w-0 flex-1 lg:max-w-xl"
            className="h-9 bg-background"
            data-testid="input-employee-search"
          />

          <div className="flex flex-wrap items-center gap-2">
            <div className="inline-flex rounded-lg border bg-muted/40 p-1">
              {(["Active", "Inactive", "All"] as const).map((status) => (
                <Button
                  key={status}
                  size="sm"
                  variant={empStatusFilter === status ? "secondary" : "ghost"}
                  aria-pressed={empStatusFilter === status}
                  onClick={() => setEmpStatusFilter(status)}
                  data-testid={`button-emp-filter-${status.toLowerCase()}`}
                >
                  {t(`payroll.${status === "Active" ? "active" : status === "Inactive" ? "inactive" : "all"}`)}
                </Button>
              ))}
            </div>

            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button variant="outline" data-testid="button-employee-groups">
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
