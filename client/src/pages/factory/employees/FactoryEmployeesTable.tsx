import { labelSet } from "@/i18n/labelSet";
// Extracted from ./FactoryEmployees.tsx
import { Skeleton } from "@/components/ui/skeleton";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { ErrorState } from "@/components/ui/page-state";
import {
  PEOPLE_TABLE_HEAD_CLASS,
  PeopleEmptyRow,
  PeopleRowActions,
  PersonNameCell,
  PersonStatusBadge,
} from "@/pages/factory/people/PeopleRoster";
import type { Employee } from "./useFactoryEmployeesState";
import { useDisplayUsdFormatter } from "@/hooks/use-display-usd-formatter";
import { defineLoadedTableColumns } from "@/hooks/useLoadedTableColumnMenus";
import { useToolbarColumnRules } from "@/pages/stock-ledger/useToolbarColumnRules";
import type { useFactoryEmployeesState } from "./useFactoryEmployeesState";
import type { ExistingRecordChangeAccess } from "@/hooks/useExistingRecordChangeAccess";
import type { Dispatch } from "react";
import type { SetStateAction } from "react";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryStaffCatalog, factoryStaffText } from "@/i18n/catalog/factory-staff";
import { TableTotals } from "@/components/ui/table-totals";
import { sumRows } from "@/lib/sumRows";

// The legacy response is bounded; only enable this allowlist when the server says no rows were omitted.
const employeeColumns = defineLoadedTableColumns(
  ["employee", "department", "status"] as const,
  labelSet(
    { employee: "factory-staff.employee", department: "factory-staff.department", status: "factory-staff.status" },
    factoryStaffText
  ),
  { employee: "text", department: "text", status: "text" },
  {
    employee: (row: Employee) =>
      [`${row.firstName} ${row.lastName}`.trim(), row.code].filter(Boolean).join(" — ") || null,
    department: (row: Employee) => row.department || null,
    status: (row: Employee) =>
      row.active ? factoryStaffText("factory-staff.active") : factoryStaffText("factory-staff.inactive"),
  }
);

export function FactoryEmployeesTable({
  filterScope,
  listComplete,
  isLoading,
  isError,
  employeesData,
  refetch,
  filtered,
  search,
  statusFilter,
  activeFilterCount,
  navigate,
  recordChanges,
  openEdit,
  setEndingContractEmployee,
  reactivateMutation,
}: {
  filterScope: string;
  listComplete: boolean;
  isLoading: boolean;
  isError: boolean;
  employeesData: Employee[] | undefined;
  refetch: () => Promise<unknown>;
  filtered: Employee[];
  search: string;
  statusFilter: string;
  activeFilterCount: 0 | 1;
  navigate: ReturnType<typeof useFactoryEmployeesState>["navigate"];
  recordChanges: ExistingRecordChangeAccess;
  openEdit: (emp: Employee) => void;
  setEndingContractEmployee: Dispatch<SetStateAction<Employee | null>>;
  reactivateMutation: ReturnType<typeof useFactoryEmployeesState>["reactivateMutation"];
}) {
  const { t } = useModuleTranslation(factoryStaffCatalog);
  const canFilter = listComplete && !isLoading && !isError;
  const rules = useToolbarColumnRules(
    canFilter ? filtered : [],
    employeeColumns,
    filterScope,
    "factory-employee-directory",
    t("factory-staff.employeeColumnFilters")
  );
  const shown = canFilter ? rules.filteredRows : filtered;
  function renderDirectoryRows() {
    if (isLoading) return <DirectorySkeletonRows />;
    if (isError && !employeesData)
      return (
        <TableRow>
          <TableCell colSpan={8}>
            <ErrorState
              onAction={() => void refetch()}
              actionLabel={t("factory-staff.tryAgain")}
              className="border-0"
            />
          </TableCell>
        </TableRow>
      );
    if (!shown.length)
      return (
        <PeopleEmptyRow
          colSpan={8}
          title={rules.noMatches ? t("factory-staff.noEmployeesMatchThe") : t("factory-staff.noEmployeesFound")}
          hint={
            rules.noMatches || search || statusFilter !== "All" || activeFilterCount > 0
              ? t("factory-staff.tryAdjustingYourSearch")
              : t("factory-staff.addYourFirstEmployee")
          }
        />
      );
    return shown.map((emp, idx) => (
      <EmployeeDirectoryRow
        key={emp.id}
        {...{ emp, idx, navigate, recordChanges, openEdit, setEndingContractEmployee, reactivateMutation }}
      />
    ));
  }
  return (
    <>
      {canFilter ? (
        rules.controls
      ) : !isLoading && !isError && employeesData?.length ? (
        <p className="text-xs text-muted-foreground" data-testid="factory-employee-directory-incomplete">
          {t("factory-staff.columnFiltersAreUnavailable")}
        </p>
      ) : null}
      <div
        data-horizontal-scroll="true"
        className="overflow-x-auto rounded-xl border border-border/70 bg-card/70 shadow-sm"
      >
        <Table mobileLayout="cards" wrapperClassName="overflow-visible" className="w-full md:min-w-[52rem]">
          <EmployeeTableHeader />
          <TableBody>{renderDirectoryRows()}</TableBody>
          <EmployeeTotals employees={rules.filteredRows} />
        </Table>
      </div>
    </>
  );
}

function DirectorySkeletonRows() {
  return [...Array(6)].map((_, i) => (
    <TableRow key={i}>
      <TableCell className="ps-3 pe-1">
        <Skeleton className="mx-auto h-4 w-5" />
      </TableCell>
      <TableCell>
        <div className="flex items-center gap-3">
          <Skeleton className="h-8 w-8 rounded-full" />
          <Skeleton className="h-4 w-36" />
        </div>
      </TableCell>
      <TableCell>
        <Skeleton className="h-4 w-20" />
      </TableCell>
      <TableCell>
        <Skeleton className="h-4 w-20" />
      </TableCell>
      <TableCell>
        <Skeleton className="ms-auto h-4 w-20" />
      </TableCell>
      <TableCell>
        <Skeleton className="ms-auto h-4 w-20" />
      </TableCell>
      <TableCell>
        <Skeleton className="h-5 w-16 rounded-full" />
      </TableCell>
      <TableCell></TableCell>
    </TableRow>
  ));
}

/** An incomplete directory passes no rows here, so it never shows a partial total. */
function EmployeeTotals({ employees }: { employees: readonly Employee[] }) {
  const fmt = useDisplayUsdFormatter();
  if (employees.length === 0) return null;
  return (
    <TableTotals
      labelSpan={4}
      totals={[
        fmt(sumRows(employees, (employee) => employee.monthlySalary)),
        fmt(sumRows(employees, (employee) => employee.currentBalance)),
      ]}
      trailing={2}
    />
  );
}

function EmployeeTableHeader() {
  const { t } = useModuleTranslation(factoryStaffCatalog);
  return (
    <TableHeader className="sticky top-0 z-30">
      <TableRow className="border-b border-border/70 bg-muted/65 hover:bg-muted/65">
        <TableHead className={`w-10 ps-3 pe-1 text-center ${PEOPLE_TABLE_HEAD_CLASS}`}>#</TableHead>
        <TableHead className={PEOPLE_TABLE_HEAD_CLASS}>{t("factory-staff.employee")}</TableHead>
        <TableHead className={PEOPLE_TABLE_HEAD_CLASS}>{t("factory-staff.department")}</TableHead>
        <TableHead className={PEOPLE_TABLE_HEAD_CLASS}>{t("factory-staff.phone")}</TableHead>
        <TableHead className={`text-end ${PEOPLE_TABLE_HEAD_CLASS}`}>{t("factory-staff.monthlySalary")}</TableHead>
        <TableHead className={`text-end ${PEOPLE_TABLE_HEAD_CLASS}`}>{t("factory-staff.balance")}</TableHead>
        <TableHead className={`w-[96px] ${PEOPLE_TABLE_HEAD_CLASS}`}>{t("factory-staff.status")}</TableHead>
        <TableHead className="w-[104px] py-2">
          <span className="sr-only">{t("factory-staff.employeeActions")}</span>
        </TableHead>
      </TableRow>
    </TableHeader>
  );
}

function EmployeeDirectoryRow({
  emp,
  idx,
  navigate,
  recordChanges,
  openEdit,
  setEndingContractEmployee,
  reactivateMutation,
}: Pick<
  Parameters<typeof FactoryEmployeesTable>[0],
  "navigate" | "recordChanges" | "openEdit" | "setEndingContractEmployee" | "reactivateMutation"
> & { emp: Employee; idx: number }) {
  const fmt = useDisplayUsdFormatter();
  const fullName = `${emp.firstName} ${emp.lastName}`;
  const balance = parseFloat(emp.currentBalance || "0");
  return (
    <TableRow
      className="group cursor-pointer transition-colors hover:bg-primary/5"
      onClick={() => navigate(`/factory/employees/${emp.id}`)}
      data-testid={`row-employee-${emp.id}`}
    >
      <TableCell className="py-3 ps-3 pe-1 text-center font-mono text-xs tabular-nums text-muted-foreground">
        {idx + 1}
      </TableCell>
      <TableCell className="py-3">
        <PersonNameCell name={fullName} code={emp.code} testIdSuffix={`employee-${emp.id}`} />
      </TableCell>
      <TableCell className="py-3 text-sm text-muted-foreground">
        {emp.department || <span className="text-muted-foreground/40">—</span>}
      </TableCell>
      <TableCell className="py-3 text-sm text-muted-foreground">
        {emp.phone || <span className="text-muted-foreground/40">—</span>}
      </TableCell>
      <TableCell className="py-3 text-end font-mono text-sm tabular-nums text-muted-foreground">
        {fmt(emp.monthlySalary)}
      </TableCell>
      <TableCell className="py-3 text-end">
        <span
          className={`font-mono text-sm font-semibold tabular-nums ${
            balance < 0 ? "text-destructive" : "text-success-soft-foreground"
          }`}
        >
          {fmt(emp.currentBalance)}
        </span>
      </TableCell>
      <TableCell className="py-3">
        <PersonStatusBadge active={emp.active} data-testid={`badge-status-employee-${emp.id}`} />
      </TableCell>
      <TableCell className="py-3">
        {recordChanges.allowed && (
          <PeopleRowActions
            active={emp.active}
            onEdit={() => openEdit(emp)}
            onEndContract={() => setEndingContractEmployee(emp)}
            onReactivate={() => reactivateMutation.mutate(emp.id)}
            reactivating={reactivateMutation.isPending}
            testIdSuffix={{
              edit: `button-edit-employee-${emp.id}`,
              end: `button-end-contract-${emp.id}`,
              reactivate: `button-reactivate-${emp.id}`,
            }}
          />
        )}
      </TableCell>
    </TableRow>
  );
}
