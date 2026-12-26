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
import { payrollText, payrollText as t } from "@/i18n/catalog/payroll";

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

const addToGroup = (env: PayrollActionEnv, groupId: number | string, employeeId: number) =>
  env.apiRequest("POST", `/api/employee-groups/${groupId}/members/${employeeId}`, undefined);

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
      throw new Error(payrollText("payroll.invalidEmployeeGroup"));
    }
    await addToGroup(env, groupId, employee.id);
  }
}

/** Create the employee, then add it to the chosen group (the create route does not store a group). */
async function createEmployee(
  env: PayrollActionEnv,
  data: EmployeeFormData,
  exchangeRate: number | string | null | undefined
) {
  const response = await env.apiRequest("POST", API.employees.list.path, {
    ...data,
    ...salaryRateFields(data.salaryCurrency, exchangeRate),
    companyId: env.companyId,
    employeeType: "Employee",
  });
  if (!data.employeeGroupId || data.employeeGroupId === "none") return;
  const { id } = (await response.json()) as { id: number };
  // The employee exists by now: a refused group is reported, but must not leave the form open to create a second one.
  return addToGroup(env, data.employeeGroupId, id).then(
    () => undefined,
    (groupError: unknown) => ({ groupError })
  );
}

/** The balances of a delete the server refused only because money is still owed (409), else null. */
function deleteConflictOf(employee: Employee, error: unknown): EmployeeDeleteConflict | null {
  if (!(error instanceof Error) || !("requiresConfirmation" in error) || !error.requiresConfirmation) return null;
  const { employeeBalance, ledgerBalance } = error as { employeeBalance?: unknown; ledgerBalance?: unknown };
  return { employee, employeeBalance: Number(employeeBalance ?? 0), ledgerBalance: Number(ledgerBalance ?? 0) };
}

/** Ask, then delete the employee or worker (only when existing records may change). */
export async function confirmAndDeleteEmployee(
  env: PayrollActionEnv,
  employee: Employee,
  text: { question: string; done: string },
  onDeleted: () => void,
  onConflict: (conflict: EmployeeDeleteConflict) => void
) {
  if (!env.canChangeExistingRecords) return;
  if (!(await confirmAction({ title: text.question, tone: "destructive" }))) return;
  try {
    await env.apiRequest("DELETE", `/api/employees/${employee.id}`, undefined);
    env.toast({ title: payrollText("payroll.deleted"), description: text.done });
    onDeleted();
  } catch (error) {
    const conflict = deleteConflictOf(employee, error);
    if (conflict) onConflict(conflict);
    else env.showError(payrollText("payroll.deleteFailed"))(error);
  }
}

/** Delete past a non-zero balance, once the user has seen the balance and confirmed. */
export function forceDeleteEmployee(
  env: PayrollActionEnv,
  conflict: EmployeeDeleteConflict | null,
  done: string,
  onDeleted: () => void
) {
  if (!conflict || !env.canChangeExistingRecords) return;
  env
    .apiRequest("DELETE", employeeForceDeleteUrl(conflict.employee.id), undefined)
    .then(() => {
      env.toast({ title: payrollText("payroll.deleted"), description: done });
      onDeleted();
    })
    .catch(env.showError(payrollText("payroll.deleteFailed")));
}

/** The sales bonus reads one company's sales, so only that company's locations are offered. */
function bonusLocationsFor(
  sourceCompanyId: string | undefined,
  { locations, allCompanyLocations }: Pick<PayrollDirectory, "locations" | "allCompanyLocations">
) {
  return sourceCompanyId
    ? allCompanyLocations.filter((location) => String(location.companyId) === sourceCompanyId)
    : locations;
}

/** The New Employee dialog. */
function useCreateEmployee(
  env: PayrollActionEnv,
  exchangeRate: number | string | null | undefined,
  onCreated: () => void
) {
  const [createEmployeeDialogOpen, setCreateEmployeeDialogOpen] = useState(false);
  const createEmployeeForm = useForm<EmployeeFormData>();
  const createEmployeeMutation = useMutation({
    mutationFn: (data: EmployeeFormData) => createEmployee(env, data, exchangeRate),
    onSuccess: (refused) => {
      if (refused) env.showError(payrollText("payroll.updateFailed"))(refused.groupError);
      else env.toast({ title: t("payroll.employeeCreated") });
      onCreated();
      setCreateEmployeeDialogOpen(false);
      createEmployeeForm.reset();
    },
    onError: env.showError(payrollText("payroll.saveFailed")),
  });
  return { createEmployeeDialogOpen, setCreateEmployeeDialogOpen, createEmployeeForm, createEmployeeMutation };
}

/** Question before, and message after, an employee is deleted. */
const deleteEmployeeTexts = (employee: Employee) => ({
  question: payrollText("payroll.areYouSureYou3", { firstName: String(employee.firstName) }),
  done: payrollText("payroll.employeeDeleted"),
});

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
  const [deleteConflict, setDeleteConflict] = useState<EmployeeDeleteConflict | null>(null);
  const [editEmployeeDialogOpen, setEditEmployeeDialogOpen] = useState(false);
  const [editingEmployee, setEditingEmployee] = useState<Employee | null>(null);
  const [editBaleRates, setEditBaleRates] = useState<BaleRateDraft[]>([]);
  const [editBalePctRates, setEditBalePctRates] = useState<BalePctRateDraft[]>([]);
  const editEmployeeForm = useForm<EmployeeFormData>();
  const invalidateEmployees = () =>
    queryClient.invalidateQueries({ queryKey: [API.employees.list.path, env.companyId] });

  const create = useCreateEmployee(env, exchangeRate, () => void invalidateEmployees());

  const detailsLoaded = useEditEmployeeLoader({
    editingEmployee,
    editEmployeeForm,
    employeeGroups,
    setEditBaleRates,
    setEditBalePctRates,
    onLoadFailed: (error) => {
      env.showError(payrollText("payroll.loadFailed"))(error);
      setEditEmployeeDialogOpen(false);
      setEditingEmployee(null);
    },
  });

  const editEmployeeMutation = useMutation({
    mutationFn: async (data: EmployeeFormData) => {
      env.assertCanChangeRecords();
      if (!editingEmployee) throw new Error(payrollText("payroll.noEmployeeSelected"));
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
      env.toast({ title: t("payroll.employeeUpdated"), description: t("payroll.allEmployeeDetails") });
      void invalidateEmployees();
      setEditEmployeeDialogOpen(false);
      setEditingEmployee(null);
    },
    onError: env.showError(payrollText("payroll.updateFailed")),
  });

  const handleForceDeleteEmployee = () =>
    forceDeleteEmployee(env, deleteConflict, payrollText("payroll.employeeForceDeleted"), () => {
      void invalidateEmployees();
      setDeleteConflict(null);
    });

  return {
    openCreateEmployee: () => create.setCreateEmployeeDialogOpen(true),
    openEditEmployee: (employee) => {
      setEditingEmployee(employee);
      setEditEmployeeDialogOpen(true);
    },
    deleteEmployee: (employee) =>
      void confirmAndDeleteEmployee(
        env,
        employee,
        deleteEmployeeTexts(employee),
        () => void invalidateEmployees(),
        setDeleteConflict
      ),
    create: {
      ...create,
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
      detailsLoaded,
      employeeGroups,
      otherCompanies: directory.otherCompanies,
      selectedCompany: directory.selectedCompany,
      locations: directory.locations,
      allCompanyLocations: directory.allCompanyLocations,
      editBaleRates,
      setEditBaleRates,
      editBalePctRates,
      setEditBalePctRates,
      pctLocations: bonusLocationsFor(editEmployeeForm.watch("salesBonusPctSourceCompanyId"), directory),
    },
  };
}
