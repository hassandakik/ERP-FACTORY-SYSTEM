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
import { PersonFormDialog } from "@/pages/factory/people/PersonFormDialog";
import { EmployeeFormFields, type EmployeeFormValues } from "@/pages/factory/people/EmployeeFormFields";
import {
  projectPeopleReport,
  exportPeopleTableExcel,
  exportPeopleTablePdf,
  type PeopleExportColumn,
  type PeopleExportSpec,
} from "@/pages/factory/people/peopleExport";
import { emptyForm, useFactoryEmployeesState, type Employee } from "./useFactoryEmployeesState";
import { useDisplayUsdFormatter } from "@/hooks/use-display-usd-formatter";
import {
  FactoryEmployeesDialogSection,
  FactoryEmployeesRecalculateResultDialog,
  FactoryEmployeesRecalculateConfirmDialog,
} from "./FactoryEmployeesDialogSection";
import { FactoryEmployeesToolbar } from "./FactoryEmployeesToolbar";
import { FactoryEmployeesTable } from "./FactoryEmployeesTable";
import { API } from "@/lib/api/endpoints";

export default function FactoryEmployees() {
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
    recalcConfirmOpen,
    recalcMutation,
    recalcResult,
    recalcResultOpen,
    recordChanges,
    search,
    setCreateOpen,
    setEditingEmployee,
    setEndingContractEmployee,
    setFormData,
    setRecalcConfirmOpen,
    setRecalcResultOpen,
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
    setFormData({ ...emptyForm });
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
        title: "Export failed",
        description: error instanceof Error ? error.message : "Please try again.",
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

  return (
    <div className="space-y-5 pb-6">
      {/* Visual summary only: all payroll amounts still come from the existing calculations. */}
      <PeopleKpiCards
        loading={isLoading}
        data-testid="employees-summary"
        cards={[
          { label: "Total", value: String(employees.length), icon: Users },
          { label: "Active", value: String(totalActive), icon: UserCheck2 },
          { label: "Inactive", value: String(totalInactive), icon: UserMinus },
          { label: "Monthly Payroll", value: fmt(totalMonthlySalary), icon: DollarSign, emphasis: true },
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
            label="Department"
            value={departmentFilter}
            onChange={setDepartmentFilter}
            allLabel="All departments"
            options={departments.map((value) => ({ value, label: value }))}
            testId="select-employee-department"
          />
        </PeopleFilterPanel>
      )}

      <PeopleFilterChips
        chips={
          departmentFilter !== "all"
            ? [{ key: "department", label: "Department", value: departmentFilter, onRemove: clearFilters }]
            : []
        }
        resultCount={filtered.length}
      />

      {/* Table */}
      <FactoryEmployeesTable
        key={JSON.stringify([employeeFilterScope, employeeListComplete])}
        filterScope={employeeFilterScope}
        listComplete={employeeListComplete}
        isLoading={isLoading}
        isError={isError}
        employeesData={employeesData}
        refetch={refetch}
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
        title={editingEmployee ? "Edit Employee" : "Add Employee"}
        description={editingEmployee ? "Update employee details" : "Fill in the employee details below"}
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

      {/* Recalculate Balances — Confirmation */}
      <FactoryEmployeesRecalculateConfirmDialog
        recalcConfirmOpen={recalcConfirmOpen}
        recalcMutation={recalcMutation}
        setRecalcConfirmOpen={setRecalcConfirmOpen}
      />

      {/* Recalculate Balances — Results */}
      <FactoryEmployeesRecalculateResultDialog
        recalcResult={recalcResult}
        recalcResultOpen={recalcResultOpen}
        setRecalcResultOpen={setRecalcResultOpen}
      />
    </div>
  );
}

function employeeDirectoryExportSpec(
  filtered: Employee[],
  formatDisplayDate: ReturnType<typeof useDateFormat>["formatDisplayDate"],
  exportProjection: ReturnType<typeof useUsdReportProjection>
): PeopleExportSpec<Employee> {
  const columns: PeopleExportColumn<Employee>[] = [
    { header: "#", type: "integer", width: 6, value: (_e, index) => index + 1 },
    { header: "Code", width: 14, value: (e) => e.code ?? "" },
    { header: "Name", width: 30, value: (e) => `${e.firstName} ${e.lastName}` },
    { header: "Department", value: (e) => e.department ?? "" },
    { header: "Phone", value: (e) => e.phone ?? "" },
    {
      header: "Join Date",
      width: 14,
      value: (e) => (e.joinDate ? formatDisplayDate(new Date(e.joinDate)) : ""),
    },
    { header: "Monthly Salary", type: "money", value: (e) => parseFloat(e.monthlySalary || "0") || 0 },
    { header: "Balance", type: "money", value: (e) => parseFloat(e.currentBalance || "0") || 0 },
    { header: "Status", width: 12, value: (e) => (e.active ? "Active" : "Inactive") },
  ];
  const salaryTotal = filtered.reduce((sum, e) => sum + (parseFloat(e.monthlySalary || "0") || 0), 0);
  const balanceTotal = filtered.reduce((sum, e) => sum + (parseFloat(e.currentBalance || "0") || 0), 0);
  return projectPeopleReport(
    {
      title: "Factory Employees",
      fileStem: "factory employees",
      columns,
      rows: filtered,
      footer: [null, "", `Total Employees: ${filtered.length}`, "", "", "", salaryTotal, balanceTotal, ""],
    },
    exportProjection
  );
}
