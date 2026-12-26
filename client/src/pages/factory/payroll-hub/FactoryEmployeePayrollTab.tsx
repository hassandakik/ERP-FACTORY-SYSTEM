import { labelSet } from "@/i18n/labelSet";
import { useOptionalCompany } from "@/contexts/CompanyContext";
import { defineLoadedTableColumns } from "@/hooks/useLoadedTableColumnMenus";
import { useToolbarColumnRules } from "@/pages/stock-ledger/useToolbarColumnRules";
import { Play, Users, Building2, WalletCards, Loader2, ChevronDown, ChevronRight } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";

import { Skeleton } from "@/components/ui/skeleton";
import { Badge } from "@/components/ui/badge";
import { useFactoryEmployeePayrollTabState } from "./useFactoryEmployeePayrollTabState";
import { DataTable, type DataTableColumnInput } from "@/components/ui/data-table";
import { useDisplayUsdFormatter } from "@/hooks/use-display-usd-formatter";
import { EmptyState, ErrorState } from "@/components/ui/page-state";
import { FactoryEmployeePayrollTabDialog } from "./FactoryEmployeePayrollTabDialog";
import { voidAsync } from "@/lib/voidAsync";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryPayrollCatalog, factoryPayrollText } from "@/i18n/catalog/factory-payroll";

type EmployeeRow = ReturnType<typeof useFactoryEmployeePayrollTabState>["employees"][number];
const employeeColumns = defineLoadedTableColumns(
  ["employee", "code", "department"] as const,
  labelSet(
    { employee: "factory-payroll.employee", code: "factory-payroll.code", department: "factory-payroll.department" },
    factoryPayrollText
  ),
  { employee: "text", code: "text", department: "text" },
  {
    employee: (r: EmployeeRow) => [r.firstName, r.lastName].filter(Boolean).join(" "),
    code: (r: EmployeeRow) => r.code,
    department: (r: EmployeeRow) => r.department || factoryPayrollText("factory-payroll.noDepartment"),
  }
);

function payrollColumns(money: ReturnType<typeof useDisplayUsdFormatter>): DataTableColumnInput<EmployeeRow>[] {
  return [
    {
      id: "employee",
      header: factoryPayrollText("factory-payroll.employee"),
      value: (employee) => [employee.firstName, employee.lastName].filter(Boolean).join(" "),
      phone: "title",
    },
    { id: "code", header: factoryPayrollText("factory-payroll.code"), value: (employee) => employee.code || "—" },
    {
      id: "department",
      header: factoryPayrollText("factory-payroll.department"),
      value: (employee) => employee.department || factoryPayrollText("factory-payroll.noDepartment"),
    },
    {
      id: "salary",
      header: factoryPayrollText("factory-payroll.monthlySalary"),
      numeric: true,
      cell: (employee) => money(employee.monthlySalary),
    },
    {
      id: "balance",
      header: factoryPayrollText("factory-payroll.balance"),
      numeric: true,
      cell: (employee) => money(employee.currentBalance),
    },
  ];
}

function PayrollSummaryBar({
  employeeCount,
  totalMonthlyBase,
  canRun,
  previewLoading,
  onRun,
}: {
  employeeCount: number;
  totalMonthlyBase: number;
  canRun: boolean;
  previewLoading: boolean;
  onRun: () => void;
}) {
  const { t, tNode } = useModuleTranslation(factoryPayrollCatalog);
  const fmt = useDisplayUsdFormatter();
  return (
    <div className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-blue-500/15 bg-blue-500/[0.07] px-4 py-4 shadow-sm dark:border-slate-700/80 dark:bg-blue-950/40 sm:px-5">
      <div className="flex min-w-0 flex-wrap items-center gap-x-5 gap-y-3 text-sm">
        <span className="inline-flex items-center gap-2 text-muted-foreground">
          <Users className="h-4 w-4 text-blue-500 dark:text-sky-400" aria-hidden="true" />
          {tNode("factory-payroll.activeEmployees", {
            employeeCount: <strong className="font-semibold text-foreground tabular-nums">{employeeCount}</strong>,
          })}
        </span>
        <span className="hidden h-7 w-px bg-border sm:block" aria-hidden="true" />
        <span className="inline-flex items-center gap-2 text-muted-foreground">
          <WalletCards className="h-4 w-4 text-blue-500 dark:text-sky-400" aria-hidden="true" />
          {tNode("factory-payroll.basePayrollMo", {
            fmt: <strong className="font-semibold text-foreground tabular-nums">{fmt(totalMonthlyBase)}</strong>,
          })}
        </span>
      </div>
      {canRun && (
        <Button
          onClick={onRun}
          disabled={previewLoading}
          data-testid="button-run-payroll"
          className="h-11 rounded-xl bg-blue-600 px-5 font-semibold text-white shadow-md shadow-blue-500/20 transition-shadow hover:bg-blue-700 hover:shadow-lg hover:shadow-blue-500/25"
        >
          {previewLoading ? <Loader2 className="me-2 h-4 w-4 animate-spin" /> : <Play className="me-2 h-4 w-4" />}
          {t("factory-payroll.runPayroll")}
        </Button>
      )}
    </div>
  );
}

export default function FactoryEmployeePayrollTab() {
  const { t } = useModuleTranslation(factoryPayrollCatalog);
  const fmt = useDisplayUsdFormatter();
  const {
    refetch,
    isError,
    employeesData,
    listComplete,
    amounts,
    deductions,
    employees,
    endDate,
    expandedGroup,
    grouped,
    isLoading,
    loadPreview,
    openPayroll,
    payDate,
    payEffectiveDate,
    payNotes,
    payrollMutation,
    payrollOpen,
    previewLoading,
    previewRows,
    recordChanges,
    setAmounts,
    setDeductions,
    setEndDate,
    setExpandedGroup,
    setPayDate,
    setPayEffectiveDate,
    setPayNotes,
    setPayrollOpen,
    setStartDate,
    startDate,
    totalMonthlyBase,
    totalNet,
  } = useFactoryEmployeePayrollTabState();
  const company = useOptionalCompany()?.selectedCompany;
  const ready = listComplete && !payrollOpen;
  const rules = useToolbarColumnRules(
    ready ? employees : [],
    employeeColumns,
    JSON.stringify([company?.id, company?.role, ready]),
    "employee-payroll",
    t("factory-payroll.employeeColumnFilters")
  );
  const shown = ready ? rules.filteredRows : employees;

  if (isLoading) {
    return (
      <div className="space-y-2">
        {[...Array(5)].map((_, i) => (
          <Skeleton key={i} className="h-12 w-full" />
        ))}
      </div>
    );
  }
  if (isError && !employeesData) {
    return <ErrorState onAction={() => void refetch()} actionLabel={t("factory-payroll.tryAgain")} />;
  }

  return (
    <div className="space-y-4">
      <PayrollSummaryBar
        employeeCount={employees.length}
        totalMonthlyBase={totalMonthlyBase}
        canRun={recordChanges.allowed}
        previewLoading={previewLoading}
        onRun={voidAsync(openPayroll)}
      />

      {listComplete ? (
        rules.controls
      ) : (
        <p className="text-xs text-muted-foreground">{t("factory-payroll.theCompleteEmployeeDirectory")}</p>
      )}
      {ready && rules.active ? (
        <Card className="overflow-x-auto">
          <p className="p-3 text-xs text-muted-foreground">{t("factory-payroll.filteredViewOnlyPayroll")}</p>
          <DataTable
            rows={shown}
            columns={payrollColumns(fmt)}
            rowKey={(employee) => employee.id}
            emptyMessage={t("factory-payroll.noMatchingEmployees")}
          />
        </Card>
      ) : employees.length === 0 ? (
        <EmptyState icon={Users} title={t("factory-payroll.noActiveEmployeesFound")} />
      ) : (
        <div className="space-y-2.5">
          {Object.entries(grouped).map(([dept, emps]) => {
            const deptTotal = emps.reduce((s, e) => s + parseFloat(e.monthlySalary || "0"), 0);
            const isExpanded = expandedGroup === dept;
            return (
              <Card
                key={dept}
                className={`overflow-hidden rounded-2xl border bg-card shadow-sm transition-colors dark:bg-slate-900/80 ${isExpanded ? "border-blue-500/45 ring-1 ring-blue-500/15" : "border-border/80 hover:border-blue-400/35"}`}
              >
                <button
                  type="button"
                  aria-expanded={isExpanded}
                  className="w-full rounded-2xl text-start outline-none transition-colors hover:bg-blue-500/[0.045] focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-blue-500"
                  onClick={() => setExpandedGroup(isExpanded ? null : dept)}
                  data-testid={`button-toggle-dept-${dept}`}
                >
                  <CardHeader className="flex flex-row items-center justify-between gap-3 px-4 py-4 sm:px-5">
                    <CardTitle className="flex min-w-0 items-center gap-3 text-sm font-semibold sm:text-base">
                      {isExpanded ? (
                        <ChevronDown className="h-4 w-4 shrink-0" />
                      ) : (
                        <ChevronRight className="h-4 w-4 shrink-0 rtl:-scale-x-100" />
                      )}
                      <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-blue-500/15 bg-blue-500/10 text-blue-600 dark:text-sky-300">
                        <Building2 className="h-4 w-4" aria-hidden="true" />
                      </span>
                      <span className="min-w-0 truncate" title={dept}>
                        {dept}
                      </span>
                      <Badge
                        variant="secondary"
                        className="ms-1 border border-border/60 bg-muted/80 px-2.5 py-0.5 font-semibold tabular-nums"
                      >
                        {emps.length}
                      </Badge>
                    </CardTitle>
                    <span className="shrink-0 text-end text-sm font-semibold tabular-nums text-foreground sm:text-base">
                      {fmt(deptTotal)}
                      <span className="ms-0.5 text-xs font-normal text-muted-foreground sm:text-sm">/mo</span>
                    </span>
                  </CardHeader>
                </button>
                {isExpanded && <DepartmentPayrollTable employees={emps} />}
              </Card>
            );
          })}
        </div>
      )}

      <FactoryEmployeePayrollTabDialog
        amounts={amounts}
        deductions={deductions}
        employees={employees}
        endDate={endDate}
        loadPreview={loadPreview}
        payDate={payDate}
        payEffectiveDate={payEffectiveDate}
        payNotes={payNotes}
        payrollMutation={payrollMutation}
        payrollOpen={payrollOpen}
        previewLoading={previewLoading}
        previewRows={previewRows}
        setAmounts={setAmounts}
        setDeductions={setDeductions}
        setEndDate={setEndDate}
        setPayDate={setPayDate}
        setPayEffectiveDate={setPayEffectiveDate}
        setPayNotes={setPayNotes}
        setPayrollOpen={setPayrollOpen}
        setStartDate={setStartDate}
        startDate={startDate}
        totalNet={totalNet}
      />
    </div>
  );
}

function DepartmentPayrollTable({ employees: emps }: { employees: EmployeeRow[] }) {
  const { t } = useModuleTranslation(factoryPayrollCatalog);
  const fmt = useDisplayUsdFormatter();
  return (
    <CardContent className="border-t border-border/70 bg-background/60 p-0 pb-2">
      <div className="overflow-x-auto">
        <DataTable
          columns={[
            {
              id: "employee",
              header: t("factory-payroll.employee"),
              headerClassName: "ps-6",
              className: "ps-6 font-medium",
              cell: (emp) => (
                <>
                  {emp.firstName} {emp.lastName}
                </>
              ),
            },
            {
              id: "code",
              header: t("factory-payroll.code"),
              className: "text-muted-foreground text-sm",
              cell: (emp) => emp.code || "—",
            },
            {
              id: "monthlySalary",
              header: t("factory-payroll.monthlySalary"),
              numeric: true,
              className: "font-mono",
              cell: (emp) => fmt(emp.monthlySalary),
            },
            {
              id: "balance",
              header: t("factory-payroll.balance"),
              numeric: true,
              className: (emp) =>
                `font-mono ${parseFloat(emp.currentBalance) > 0 ? "text-success-soft-foreground" : ""}`,
              cell: (emp) => fmt(emp.currentBalance),
            },
          ]}
          rows={emps}
          rowKey={(emp) => emp.id}
          rowProps={(emp) => ({ "data-testid": `row-employee-${emp.id}` })}
        />
      </div>
    </CardContent>
  );
}
