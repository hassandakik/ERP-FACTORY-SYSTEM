import { labelSet } from "@/i18n/labelSet";
import { useOptionalCompany } from "@/contexts/CompanyContext";
import { defineLoadedTableColumns } from "@/hooks/useLoadedTableColumnMenus";
import { useToolbarColumnRules } from "@/pages/stock-ledger/useToolbarColumnRules";
import { Banknote, Users, ArrowDownCircle } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { EmptyState, ErrorState } from "@/components/ui/page-state";
import { useFactoryEmployeeWithdrawalsTabState } from "./useFactoryEmployeeWithdrawalsTabState";
import { FactoryEmployeeBulkWithdrawalDialog } from "./FactoryEmployeeBulkWithdrawalDialog";
import { FactoryEmployeeWithdrawalsTabDialog } from "./FactoryEmployeeWithdrawalsTabDialog";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryPayrollCatalog, factoryPayrollText } from "@/i18n/catalog/factory-payroll";
import { EmployeeBalances } from "./EmployeeBalances";

type EmployeeRow = ReturnType<typeof useFactoryEmployeeWithdrawalsTabState>["employees"][number];
const employeeColumns = defineLoadedTableColumns(
  ["employee", "code"] as const,
  labelSet({ employee: "factory-payroll.employee", code: "factory-payroll.code" }, factoryPayrollText),
  { employee: "text", code: "text" },
  {
    employee: (r: EmployeeRow) => [r.firstName, r.lastName].filter(Boolean).join(" "),
    code: (r: EmployeeRow) => r.code,
  }
);

export default function FactoryEmployeeWithdrawalsTab() {
  const { t } = useModuleTranslation(factoryPayrollCatalog);
  const {
    wrapAdminAction,
    AdminDialog,
    recordChanges,
    setSingleOpen,
    singleOpen,
    setBulkOpen,
    bulkOpen,
    setSingleForm,
    singleForm,
    isError,
    employeesData,
    listComplete,
    refetch,
    employees,
    cashAccounts,
    singleMutation,
    bulkMutation,
  } = useFactoryEmployeeWithdrawalsTabState();
  const company = useOptionalCompany()?.selectedCompany;
  const ready = listComplete && !singleOpen && !bulkOpen;
  const rules = useToolbarColumnRules(
    ready ? employees : [],
    employeeColumns,
    JSON.stringify([company?.id, company?.role, ready]),
    "employee-balances",
    t("factory-payroll.employeeColumnFilters")
  );
  const shown = ready ? rules.filteredRows : employees;

  return (
    <div className="space-y-4">
      {/* Employees hub "Withdrawals" tab: the Payroll hub PageHeader titles the page; keep the actions only. */}
      <div className="flex flex-wrap gap-3 items-center justify-end">
        {recordChanges.allowed && (
          <div className="flex gap-2">
            <Button variant="outline" onClick={() => setSingleOpen(true)} data-testid="button-withdraw-single">
              <ArrowDownCircle className="h-4 w-4 me-2" />
              {t("factory-payroll.withdrawSingle")}
            </Button>
            <Button onClick={() => setBulkOpen(true)} data-testid="button-withdraw-bulk">
              <Users className="h-4 w-4 me-2" />
              {t("factory-payroll.withdrawAllBulk")}
            </Button>
          </div>
        )}
      </div>

      {listComplete
        ? rules.controls
        : employeesData && (
            <p className="text-xs text-muted-foreground">{t("factory-payroll.theCompleteEmployeeDirectory")}</p>
          )}
      {ready && rules.active && !shown.length && (
        <p className="text-sm text-muted-foreground">{t("factory-payroll.noMatchingEmployees")}</p>
      )}
      {isError && !employeesData ? (
        <ErrorState onAction={() => void refetch()} actionLabel={t("factory-payroll.tryAgain")} />
      ) : employees.length === 0 ? (
        <EmptyState icon={Users} title={t("factory-payroll.noActiveEmployeesFound")} />
      ) : (
        <Card>
          <CardHeader className="pb-3">
            <CardTitle className="text-sm text-muted-foreground font-normal flex items-center gap-2">
              <Banknote className="h-4 w-4" />
              {t("factory-payroll.currentBalances")}
            </CardTitle>
          </CardHeader>
          <CardContent className="p-0">
            <EmployeeBalances {...{ employees: shown, listComplete, recordChanges, setSingleForm, setSingleOpen }} />
          </CardContent>
        </Card>
      )}

      {/* Single Withdrawal Dialog */}
      <FactoryEmployeeWithdrawalsTabDialog
        cashAccounts={cashAccounts}
        employees={employees}
        setSingleOpen={setSingleOpen}
        singleForm={singleForm}
        singleMutation={singleMutation}
        singleOpen={singleOpen}
        wrapAdminAction={wrapAdminAction}
      />
      {/* Bulk Withdrawal Dialog */}
      <FactoryEmployeeBulkWithdrawalDialog
        bulkMutation={bulkMutation}
        bulkOpen={bulkOpen}
        cashAccounts={cashAccounts}
        employees={employees}
        setBulkOpen={setBulkOpen}
        wrapAdminAction={wrapAdminAction}
      />
      {AdminDialog}
    </div>
  );
}
