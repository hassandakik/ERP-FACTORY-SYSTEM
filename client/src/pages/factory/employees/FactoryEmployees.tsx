import { useUsdReportProjection } from "@/hooks/use-usd-report-projection";
import { searchAny } from "@shared/searchNormalization";
import { Users, DollarSign, UserCheck2, UserMinus } from "lucide-react";
import { useDateFormat } from "@/contexts/DateFormatContext";
import {
  PeopleFilterChips,
  PeopleFilterPanel,
  PeopleFilterSelect,
  PeopleKpiCards,
  matchesPeopleStatus,
} from "@/pages/factory/people/PeopleRoster";
import { peopleStatusCard, type PeopleStatusFilter } from "@/pages/factory/people/PeopleRosterParts";
import { PersonFormDialog } from "@/pages/factory/people/PersonFormDialog";
import { EmployeeFormFields, type EmployeeFormValues } from "@/pages/factory/people/EmployeeFormFields";
import { exportPeopleTableExcel, exportPeopleTablePdf } from "@/pages/factory/people/peopleExport";
import { emptyForm, useFactoryEmployeesState, type Employee } from "./useFactoryEmployeesState";
import { useDisplayUsdFormatter } from "@/hooks/use-display-usd-formatter";
import { FactoryEmployeesDialogSection } from "./FactoryEmployeesDialogSection";
import { FactoryEmployeesToolbar } from "./FactoryEmployeesToolbar";
import { FactoryEmployeesTable } from "./FactoryEmployeesTable";
import { toIsoLocalDate } from "@/lib/format/dates";
import { API } from "@/lib/api/endpoints";
import { employeeDirectoryExportSpec } from "./employeeDirectoryExportSpec";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryStaffCatalog } from "@/i18n/catalog/factory-staff";

export default function FactoryEmployees() {
  const { t } = useModuleTranslation(factoryStaffCatalog);
  const exportProjection = useUsdReportProjection();
  const fmt = useDisplayUsdFormatter();
  const {
    departmentFilter,
    exportBusy,
    filtersOpen,
    setDepartmentFilter,
    setExportBusy,
    setFiltersOpen,
    toast,
    refetch,
    isError,
    employeesData,
    employeeListComplete,
    employeeFilterScope,
    createMutation,
    createOpen,
    deactivateMutation,
    editingEmployee,
    employees,
    endingContractEmployee,
    formData,
    isLoading,
    navigate,
    reactivateMutation,
    recordChanges,
    search,
    setCreateOpen,
    setEditingEmployee,
    setEndingContractEmployee,
    setFormData,
    setSearch,
    setStatusFilter,
    statusFilter,
    updateMutation,
  } = useFactoryEmployeesState();
  const { formatDisplayDate } = useDateFormat();

  function parseCodeNum(code: string | null | undefined) {
    if (!code) return Infinity;
    const m = code.match(/(\d+)$/);
    return m ? parseInt(m[1], 10) : Infinity;
  }

  const filtered = employees
    .filter((e) => {
      const matchesSearch = searchAny(search, `${e.firstName} ${e.lastName}`, e.code);
      const matchesStatus = matchesPeopleStatus(statusFilter, e.active);
      const matchesDepartment = departmentFilter === "all" || (e.department || "") === departmentFilter;
      return matchesSearch && matchesStatus && matchesDepartment;
    })
    .sort((a, b) => parseCodeNum(a.code) - parseCodeNum(b.code));

  // Stats
  const totalActive = employees.filter((e) => e.active).length;
  const totalInactive = employees.filter((e) => !e.active).length;
  const totalMonthlySalary = employees
    .filter((e) => e.active)
    .reduce((s, e) => s + parseFloat(e.monthlySalary || "0"), 0);

  function openCreate() {
    setFormData({ ...emptyForm, joinDate: toIsoLocalDate(new Date()) });
    setCreateOpen(true);
  }

  function openEdit(emp: Employee) {
    setFormData({
      firstName: emp.firstName,
      lastName: emp.lastName,
      code: emp.code,
      department: emp.department || "",
      phone: emp.phone || "",
      monthlySalary: emp.monthlySalary || "",
      joinDate: emp.joinDate || "",
    });
    setEditingEmployee(emp);
  }

  function handleField(key: string, val: string) {
    setFormData((f) => ({ ...f, [key]: val }));
  }

  const departments = Array.from(
    new Set(employees.map((e) => e.department || "").filter((department) => department.trim() !== ""))
  ).sort((left, right) => left.localeCompare(right));
  const activeFilterCount = departmentFilter !== "all" ? 1 : 0;
  const clearFilters = () => setDepartmentFilter("all");

  const exportSpec = () => employeeDirectoryExportSpec(filtered, formatDisplayDate, exportProjection);
  const runExport = async (format: "excel" | "pdf") => {
    setExportBusy(true);
    try {
      if (format === "excel") await exportPeopleTableExcel(exportSpec());
      else await exportPeopleTablePdf(exportSpec());
    } catch (error) {
      toast({
        title: t("factory-staff.exportFailed"),
        description: error instanceof Error ? error.message : t("factory-staff.pleaseTryAgain"),
        variant: "destructive",
      });
    } finally {
      setExportBusy(false);
    }
  };

  const canCreateEmployee = recordChanges.canCreate("POST", API.factory.employees.path);
  const closeForm = () => {
    setCreateOpen(false);
    setEditingEmployee(null);
  };

  const statusCard = (status: PeopleStatusFilter) => peopleStatusCard(status, statusFilter, setStatusFilter);
  const employeeStatus = { listComplete: employeeListComplete, isLoading, isError, employeesData, refetch };
  return (
    <div className="space-y-5 pb-6">
      {/* Visual summary only: all payroll amounts still come from the existing calculations. */}
      <PeopleKpiCards
        loading={isLoading}
        data-testid="employees-summary"
        cards={[
          { label: t("factory-staff.total"), value: String(employees.length), icon: Users, ...statusCard("All") },
          { label: t("factory-staff.active"), value: String(totalActive), icon: UserCheck2, ...statusCard("Active") },
          {
            label: t("factory-staff.inactive"),
            value: String(totalInactive),
            icon: UserMinus,
            ...statusCard("Inactive"),
          },
          {
            label: t("factory-staff.monthlyPayroll"),
            value: fmt(totalMonthlySalary),
            icon: DollarSign,
            emphasis: true,
          },
        ]}
      />

      <FactoryEmployeesToolbar
        search={search}
        setSearch={setSearch}
        statusFilter={statusFilter}
        setStatusFilter={setStatusFilter}
        runExport={runExport}
        filtered={filtered}
        exportBusy={exportBusy}
        canCreateEmployee={canCreateEmployee}
        openCreate={openCreate}
        filtersOpen={filtersOpen}
        setFiltersOpen={setFiltersOpen}
        activeFilterCount={activeFilterCount}
        clearFilters={clearFilters}
      />

      {filtersOpen && (
        <PeopleFilterPanel>
          <PeopleFilterSelect
            label={t("factory-staff.department")}
            value={departmentFilter}
            onChange={setDepartmentFilter}
            allLabel={t("factory-staff.allDepartments")}
            options={departments.map((value) => ({ value, label: value }))}
            testId="select-employee-department"
          />
        </PeopleFilterPanel>
      )}

      <DepartmentSection departmentFilter={departmentFilter} clearFilters={clearFilters} filtered={filtered} />

      {/* Table */}
      <FactoryEmployeesTable
        key={JSON.stringify([employeeFilterScope, employeeListComplete])}
        filterScope={employeeFilterScope}
        {...employeeStatus}
        filtered={filtered}
        search={search}
        statusFilter={statusFilter}
        activeFilterCount={activeFilterCount}
        navigate={navigate}
        recordChanges={recordChanges}
        openEdit={openEdit}
        setEndingContractEmployee={setEndingContractEmployee}
        reactivateMutation={reactivateMutation}
      />

      <PersonFormDialog
        open={createOpen || !!editingEmployee}
        onOpenChange={(open) => {
          if (!open) closeForm();
        }}
        title={editingEmployee ? t("factory-staff.editEmployee") : t("factory-staff.addEmployee")}
        description={editingEmployee ? t("factory-staff.updateEmployeeDetails") : t("factory-staff.fillInTheEmployee")}
        onSave={() => {
          if (editingEmployee) {
            updateMutation.mutate({ id: editingEmployee.id, data: formData });
          } else {
            createMutation.mutate(formData);
          }
        }}
        saving={createMutation.isPending || updateMutation.isPending}
        canSave={editingEmployee ? recordChanges.allowed : canCreateEmployee}
        testIds={{ dialog: "dialog-employee-form", cancel: "button-cancel", save: "button-save" }}
      >
        {/* The code is set once on create; editing still sends the stored code unchanged. */}
        <EmployeeFormFields
          values={editingEmployee ? { ...formData, code: undefined } : formData}
          onChange={(key: keyof EmployeeFormValues, value: string) => handleField(key, value)}
        />
      </PersonFormDialog>

      {/* End Contract Confirmation Dialog */}
      <FactoryEmployeesDialogSection
        deactivateMutation={deactivateMutation}
        employees={employees}
        endingContractEmployee={endingContractEmployee}
        setEndingContractEmployee={setEndingContractEmployee}
      />
    </div>
  );
}

function DepartmentSection({
  departmentFilter,
  clearFilters,
  filtered,
}: {
  departmentFilter: ReturnType<typeof useFactoryEmployeesState>["departmentFilter"];
  clearFilters: () => void;
  filtered: Employee[];
}) {
  const { t } = useModuleTranslation(factoryStaffCatalog);
  return (
    <PeopleFilterChips
      chips={
        departmentFilter !== "all"
          ? [
              {
                key: "department",
                label: t("factory-staff.department"),
                value: departmentFilter,
                onRemove: clearFilters,
              },
            ]
          : []
      }
      resultCount={filtered.length}
    />
  );
}
