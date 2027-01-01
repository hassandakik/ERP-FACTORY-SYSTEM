import { labelSet } from "@/i18n/labelSet";
// Extracted from ./FactoryEmployees.tsx
import { ErrorState } from "@/components/ui/page-state";
import {
  PEOPLE_TABLE_HEAD_CLASS,
  PeopleEmptyMessage,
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
import { sumRows } from "@/lib/sumRows";
import { DataTable, type DataTableColumn } from "@/components/ui/data-table";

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
  const fmt = useDisplayUsdFormatter();
  return (
    <>
      {canFilter ? rules.controls : !isLoading && !isError && <IncompleteDirectoryNote employees={employeesData} />}
      <DataTable
        columns={[
          ...identityColumns(t),
          ...balanceColumns(t, fmt),
          recordColumn({ t, recordChanges, openEdit, setEndingContractEmployee, reactivateMutation }),
        ]}
        rows={shown}
        rowKey={(emp) => emp.id}
        onRowClick={(emp) => navigate(`/factory/employees/${emp.id}`)}
        rowProps={(emp) => ({
          className: "group transition-colors hover:bg-primary/5",
          "data-testid": `row-employee-${emp.id}`,
        })}
        loading={isLoading}
        loadingMessage={t("factory-staff.loading")}
        error={isError && !employeesData}
        errorMessage={
          <ErrorState onAction={() => void refetch()} actionLabel={t("factory-staff.tryAgain")} className="border-0" />
        }
        emptyMessage={
          <NoEmployees
            noMatches={rules.noMatches}
            searching={[search, statusFilter !== "All", activeFilterCount].some(Boolean)}
          />
        }
        // An incomplete directory never shows a partial total.
        totalRows={canFilter ? shown : null}
        className="w-full md:min-w-[52rem]"
        wrapperClassName="rounded-xl border-border/70 bg-card/70 shadow-sm"
      />
    </>
  );
}

function IncompleteDirectoryNote({ employees }: { employees: Employee[] | undefined }) {
  const { t } = useModuleTranslation(factoryStaffCatalog);
  if (!employees?.length) return null;
  return (
    <p className="text-xs text-muted-foreground" data-testid="factory-employee-directory-incomplete">
      {t("factory-staff.columnFiltersAreUnavailable")}
    </p>
  );
}

function NoEmployees({ noMatches, searching }: { noMatches: boolean; searching: boolean }) {
  const { t } = useModuleTranslation(factoryStaffCatalog);
  return (
    <PeopleEmptyMessage
      title={noMatches ? t("factory-staff.noEmployeesMatchThe") : t("factory-staff.noEmployeesFound")}
      hint={
        noMatches || searching ? t("factory-staff.tryAdjustingYourSearch") : t("factory-staff.addYourFirstEmployee")
      }
    />
  );
}

type Translate = typeof factoryStaffText;
type RowActions = Pick<
  Parameters<typeof FactoryEmployeesTable>[0],
  "recordChanges" | "openEdit" | "setEndingContractEmployee" | "reactivateMutation"
>;

function identityColumns(t: Translate): DataTableColumn<Employee>[] {
  const missing = <span className="text-muted-foreground/40">—</span>;
  return [
    {
      id: "number",
      header: "#",
      width: "2.5rem",
      align: "center",
      phone: "hidden",
      headerClassName: `ps-3 pe-1 ${PEOPLE_TABLE_HEAD_CLASS}`,
      className: "py-3 ps-3 pe-1 font-mono text-xs tabular-nums text-muted-foreground",
      cell: (_emp, idx) => idx + 1,
    },
    {
      id: "employee",
      header: t("factory-staff.employee"),
      phone: "title",
      headerClassName: PEOPLE_TABLE_HEAD_CLASS,
      className: "py-3",
      cell: (emp) => (
        <PersonNameCell name={`${emp.firstName} ${emp.lastName}`} code={emp.code} testIdSuffix={`employee-${emp.id}`} />
      ),
    },
    {
      id: "department",
      header: t("factory-staff.department"),
      headerClassName: PEOPLE_TABLE_HEAD_CLASS,
      className: "py-3 text-sm text-muted-foreground",
      cell: (emp) => emp.department || missing,
    },
    {
      id: "phone",
      header: t("factory-staff.phone"),
      headerClassName: PEOPLE_TABLE_HEAD_CLASS,
      className: "py-3 text-sm text-muted-foreground",
      cell: (emp) => emp.phone || missing,
    },
  ];
}

function balanceColumns(t: Translate, fmt: ReturnType<typeof useDisplayUsdFormatter>): DataTableColumn<Employee>[] {
  return [
    {
      id: "monthlySalary",
      header: t("factory-staff.monthlySalary"),
      numeric: true,
      headerClassName: PEOPLE_TABLE_HEAD_CLASS,
      className: "py-3 font-mono text-sm text-muted-foreground",
      cell: (emp) => fmt(emp.monthlySalary),
      total: (rows) => fmt(sumRows(rows, (employee) => employee.monthlySalary)),
    },
    {
      id: "balance",
      header: t("factory-staff.balance"),
      numeric: true,
      headerClassName: PEOPLE_TABLE_HEAD_CLASS,
      className: "py-3",
      cell: (emp) => (
        <span
          className={`font-mono text-sm font-semibold tabular-nums ${
            parseFloat(emp.currentBalance || "0") < 0 ? "text-destructive" : "text-success-soft-foreground"
          }`}
        >
          {fmt(emp.currentBalance)}
        </span>
      ),
      total: (rows) => fmt(sumRows(rows, (employee) => employee.currentBalance)),
    },
    {
      id: "status",
      header: t("factory-staff.status"),
      headerClassName: `w-[96px] ${PEOPLE_TABLE_HEAD_CLASS}`,
      className: "py-3",
      cell: (emp) => <PersonStatusBadge active={emp.active} data-testid={`badge-status-employee-${emp.id}`} />,
    },
  ];
}

function recordColumn({
  t,
  recordChanges,
  openEdit,
  setEndingContractEmployee,
  reactivateMutation,
}: RowActions & { t: Translate }): DataTableColumn<Employee> {
  return {
    id: "actions",
    header: "",
    label: t("factory-staff.employeeActions"),
    phone: "actions",
    headerClassName: "w-[104px] py-2",
    className: "py-3",
    cell: (emp) => {
      if (!recordChanges.allowed) return null;
      return (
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
      );
    },
  };
}
