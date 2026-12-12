import { useState } from "react";
import { useForm, type UseFormReturn } from "react-hook-form";
import { useMutation } from "@tanstack/react-query";
import type { Employee } from "@shared/schema";
import { confirmAction } from "@/components/ConfirmHost";
import { useCurrencyContext } from "@/contexts/CurrencyContext";
import { queryClient } from "@/lib/queryClient";
import { API } from "@/lib/api/endpoints";
import type { EditEmployeeDialogProps } from "./EditEmployeeDetailsFields";
import type { BalePctRateDraft, BaleRateDraft, PayrollActionEnv, PayrollMutation } from "./payrollContracts";
import type { EmployeeFormData } from "./payrollSchemas";
import type { EmployeeDeleteConflict } from "./payrollTypes";
import { employeeForceDeleteUrl } from "./payrollUtils";
import type { PayrollDirectory } from "./usePayrollData";
import { useEditEmployeeLoader } from "./useEditEmployeeLoader";

/** Create-employee dialog and the force-delete confirmation. */
export interface EmployeeCreateController {
  createEmployeeDialogOpen: boolean;
  setCreateEmployeeDialogOpen: (open: boolean) => void;
  createEmployeeForm: UseFormReturn<EmployeeFormData>;
  createEmployeeMutation: PayrollMutation<EmployeeFormData>;
  deleteConflict: EmployeeDeleteConflict | null;
  setDeleteConflict: (conflict: EmployeeDeleteConflict | null) => void;
  handleForceDeleteEmployee: () => void;
}

export interface EmployeeRecordsController {
  openCreateEmployee: () => void;
  openEditEmployee: (employee: Employee) => void;
  deleteEmployee: (employee: Employee) => void;
  create: EmployeeCreateController;
  editDialogProps: EditEmployeeDialogProps;
}

/** The `salaryExchangeRate` a ZMW salary is saved with: the live rate when the form is saved. */
export function salaryRateFields(salaryCurrency: string | undefined, exchangeRate: number | string | null | undefined) {
  return salaryCurrency === "ZMW"
    ? { salaryExchangeRate: exchangeRate == null ? undefined : String(exchangeRate) }
    : {};
}

/**
 * Save an employee edit: details (with the ZMW salary rate), bale and bale %
 * rates, and the one employee-group membership the editor models.
 */
async function saveEmployeeEdit(
  env: PayrollActionEnv,
  employee: Employee,
  data: EmployeeFormData,
  exchangeRate: number | string | null | undefined,
  drafts: { baleRates: BaleRateDraft[]; balePctRates: BalePctRateDraft[] },
  employeeGroups: PayrollDirectory["employeeGroups"]
) {
  const { employeeGroupId, ...employeeDetails } = data;

  // employeeGroupId is not a column on employees; membership is stored in
  // employee_group_members. Sending it through the employee PATCH caused
  // the entire details update to fail at the database layer.
  await env.apiRequest("PATCH", `/api/employees/${employee.id}`, {
    ...employeeDetails,
    ...salaryRateFields(data.salaryCurrency, exchangeRate),
  });

  const baleRates = drafts.baleRates
    .filter((row) => row.locationId && row.rate)
    .map((row) => ({
      locationId: parseInt(row.locationId),
      rate: parseFloat(row.rate),
      sourceCompanyId: row.sourceCompanyId ? parseInt(row.sourceCompanyId) : null,
    }));
  const balePctRates = drafts.balePctRates
    .filter((row) => row.locationId && row.pct)
    .map((row) => ({
      locationId: parseInt(row.locationId),
      pct: parseFloat(row.pct),
      sourceCompanyId: row.sourceCompanyId ? parseInt(row.sourceCompanyId) : null,
    }));

  // These endpoints expect an object containing `rates`. Using the shared
  // request helper also makes a failed rate save reject the mutation instead
  // of closing the dialog and falsely reporting success.
  await env.apiRequest("PUT", `/api/employees/${employee.id}/bale-rates`, { rates: baleRates });
  await env.apiRequest("PUT", `/api/employees/${employee.id}/bale-pct-rates`, { rates: balePctRates });

  // The employee editor models one employee group. Remove stale membership
  // from employee groups, then add the selected group when one is chosen.
  await Promise.all(
    employeeGroups.map((group) =>
      env.apiRequest("DELETE", `/api/employee-groups/${group.id}/members/${employee.id}`, undefined)
    )
  );
  if (employeeGroupId && employeeGroupId !== "none") {
    const groupId = Number(employeeGroupId);
    if (!Number.isInteger(groupId) || !employeeGroups.some((group) => group.id === groupId)) {
      throw new Error("Invalid employee group");
    }
    await env.apiRequest("POST", `/api/employee-groups/${groupId}/members/${employee.id}`, undefined);
  }
}

/** Ask, then delete the employee (only when existing records may change). */
async function confirmAndDeleteEmployee(env: PayrollActionEnv, emp: Employee, onDeleted: () => void) {
  if (!env.canChangeExistingRecords) return;
  if (await confirmAction({ title: `Are you sure you want to delete ${emp.firstName}?`, tone: "destructive" })) {
    env
      .apiRequest("DELETE", `/api/employees/${emp.id}`, undefined)
      .then(() => {
        env.toast({ title: "Deleted", description: "Employee deleted" });
        onDeleted();
      })
      .catch(env.showError("Delete failed"));
  }
}

/** Employee master records: create, edit (details, bale rates, group) and delete. */
export function useEmployeeRecords(
  env: PayrollActionEnv,
  directory: Pick<
    PayrollDirectory,
    "employeeGroups" | "otherCompanies" | "selectedCompany" | "locations" | "allCompanyLocations"
  >
): EmployeeRecordsController {
  const { exchangeRate } = useCurrencyContext();
  const { employeeGroups } = directory;
  const [createEmployeeDialogOpen, setCreateEmployeeDialogOpen] = useState(false);
  const [deleteConflict, setDeleteConflict] = useState<EmployeeDeleteConflict | null>(null);
  const [editEmployeeDialogOpen, setEditEmployeeDialogOpen] = useState(false);
  const [editingEmployee, setEditingEmployee] = useState<Employee | null>(null);
  const [editBaleRates, setEditBaleRates] = useState<BaleRateDraft[]>([]);
  const [editBalePctRates, setEditBalePctRates] = useState<BalePctRateDraft[]>([]);
  const createEmployeeForm = useForm<EmployeeFormData>();
  const editEmployeeForm = useForm<EmployeeFormData>();
  const invalidateEmployees = () =>
    queryClient.invalidateQueries({ queryKey: [API.employees.list.path, env.companyId] });

  useEditEmployeeLoader({ editingEmployee, editEmployeeForm, employeeGroups, setEditBaleRates, setEditBalePctRates });

  const editEmployeeMutation = useMutation({
    mutationFn: async (data: EmployeeFormData) => {
      env.assertCanChangeRecords();
      if (!editingEmployee) throw new Error("No employee selected");
      return saveEmployeeEdit(
        env,
        editingEmployee,
        data,
        exchangeRate,
        { baleRates: editBaleRates, balePctRates: editBalePctRates },
        employeeGroups
      );
    },
    onSuccess: () => {
      env.toast({ title: "Employee updated", description: "All employee details were saved successfully." });
      void invalidateEmployees();
      setEditEmployeeDialogOpen(false);
      setEditingEmployee(null);
    },
    onError: env.showError("Update failed"),
  });

  const createEmployeeMutation = useMutation({
    mutationFn: async (data: EmployeeFormData) =>
      env.apiRequest("POST", API.employees.list.path, {
        ...data,
        ...salaryRateFields(data.salaryCurrency, exchangeRate),
        companyId: env.companyId,
        employeeType: "Employee",
      }),
    onSuccess: () => {
      env.toast({ title: "Employee created" });
      void invalidateEmployees();
      setCreateEmployeeDialogOpen(false);
      createEmployeeForm.reset();
    },
    onError: env.showError("Save failed"),
  });

  const handleForceDeleteEmployee = () => {
    if (!deleteConflict || !env.canChangeExistingRecords) return;
    env
      .apiRequest("DELETE", employeeForceDeleteUrl(deleteConflict.employee.id), undefined)
      .then(() => {
        env.toast({ title: "Deleted", description: "Employee force-deleted" });
        void invalidateEmployees();
        setDeleteConflict(null);
      })
      .catch(env.showError("Delete failed"));
  };

  return {
    openCreateEmployee: () => setCreateEmployeeDialogOpen(true),
    openEditEmployee: (employee) => {
      setEditingEmployee(employee);
      setEditEmployeeDialogOpen(true);
    },
    deleteEmployee: (employee) => void confirmAndDeleteEmployee(env, employee, () => void invalidateEmployees()),
    create: {
      createEmployeeDialogOpen,
      setCreateEmployeeDialogOpen,
      createEmployeeForm,
      createEmployeeMutation,
      deleteConflict,
      setDeleteConflict,
      handleForceDeleteEmployee,
    },
    editDialogProps: {
      open: editEmployeeDialogOpen,
      onOpenChange: setEditEmployeeDialogOpen,
      setEditingEmployee,
      editEmployeeForm,
      editEmployeeMutation,
      employeeGroups,
      otherCompanies: directory.otherCompanies,
      selectedCompany: directory.selectedCompany,
      locations: directory.locations,
      allCompanyLocations: directory.allCompanyLocations,
      editBaleRates,
      setEditBaleRates,
      editBalePctRates,
      setEditBalePctRates,
      pctLocations: directory.allCompanyLocations,
    },
  };
}
