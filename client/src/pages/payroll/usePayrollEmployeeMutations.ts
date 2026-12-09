// Extracted from ./usePayrollEmployeeEditing.tsx
import { useCurrencyContext } from "@/contexts/CurrencyContext";
import { useMutation } from "@tanstack/react-query";
import { queryClient } from "@/lib/queryClient";
import type { EmployeeFormData } from "./payrollSchemas";
import type { usePayrollStateAndForms } from "./usePayrollStateAndForms";
import { API } from "@/lib/api/endpoints";

export function usePayrollEmployeeMutations({
  assertCanChangeRecords,
  createEmployeeForm,
  editBalePctRates,
  editBaleRates,
  editingEmployee,
  employeeGroups,
  modeApiRequest,
  selectedCompany,
  setCreateEmployeeDialogOpen,
  setEditEmployeeDialogOpen,
  setEditingEmployee,
  showError,
  toast,
}: Pick<
  Awaited<ReturnType<typeof usePayrollStateAndForms>>,
  | "assertCanChangeRecords"
  | "createEmployeeForm"
  | "editBalePctRates"
  | "editBaleRates"
  | "editingEmployee"
  | "employeeGroups"
  | "modeApiRequest"
  | "selectedCompany"
  | "setCreateEmployeeDialogOpen"
  | "setEditEmployeeDialogOpen"
  | "setEditingEmployee"
  | "showError"
  | "toast"
>) {
  const { exchangeRate } = useCurrencyContext();
  const editEmployeeMutation = useMutation({
    mutationFn: async (data: EmployeeFormData) => {
      assertCanChangeRecords();
      if (!editingEmployee) throw new Error("No employee selected");
      const { employeeGroupId, ...employeeDetails } = data;

      // employeeGroupId is not a column on employees; membership is stored in
      // employee_group_members. Sending it through the employee PATCH caused
      // the entire details update to fail at the database layer.
      await modeApiRequest("PATCH", `/api/employees/${editingEmployee.id}`, {
        ...employeeDetails,
        ...(data.salaryCurrency === "ZMW" ? { salaryExchangeRate: exchangeRate == null ? undefined : String(exchangeRate) } : {}),
      });

      const baleRates = editBaleRates
        .filter((row) => row.locationId && row.rate)
        .map((row) => ({
          locationId: parseInt(row.locationId),
          rate: parseFloat(row.rate),
          sourceCompanyId: row.sourceCompanyId ? parseInt(row.sourceCompanyId) : null,
        }));
      const balePctRates = editBalePctRates
        .filter((row) => row.locationId && row.pct)
        .map((row) => ({
          locationId: parseInt(row.locationId),
          pct: parseFloat(row.pct),
          sourceCompanyId: row.sourceCompanyId ? parseInt(row.sourceCompanyId) : null,
        }));

      // These endpoints expect an object containing `rates`. Using the shared
      // request helper also makes a failed rate save reject the mutation instead
      // of closing the dialog and falsely reporting success.
      await modeApiRequest("PUT", `/api/employees/${editingEmployee.id}/bale-rates`, { rates: baleRates });
      await modeApiRequest("PUT", `/api/employees/${editingEmployee.id}/bale-pct-rates`, { rates: balePctRates });

      // The employee editor models one employee group. Remove stale membership
      // from employee groups, then add the selected group when one is chosen.
      await Promise.all(
        employeeGroups.map((group) =>
          modeApiRequest("DELETE", `/api/employee-groups/${group.id}/members/${editingEmployee.id}`, undefined)
        )
      );
      if (employeeGroupId && employeeGroupId !== "none") {
        const groupId = Number(employeeGroupId);
        if (!Number.isInteger(groupId) || !employeeGroups.some((group) => group.id === groupId)) {
          throw new Error("Invalid employee group");
        }
        await modeApiRequest("POST", `/api/employee-groups/${groupId}/members/${editingEmployee.id}`, undefined);
      }
    },
    onSuccess: () => {
      toast({ title: "Employee updated", description: "All employee details were saved successfully." });
      queryClient.invalidateQueries({ queryKey: [API.employees.list.path, selectedCompany?.id] });
      setEditEmployeeDialogOpen(false);
      setEditingEmployee(null);
    },
    onError: showError("Update failed"),
  });

  const createEmployeeMutation = useMutation({
    mutationFn: async (data: EmployeeFormData) =>
      modeApiRequest("POST", API.employees.list.path, {
        ...data,
        ...(data.salaryCurrency === "ZMW" ? { salaryExchangeRate: exchangeRate == null ? undefined : String(exchangeRate) } : {}),
        companyId: selectedCompany?.id,
        employeeType: "Employee",
      }),
    onSuccess: () => {
      toast({ title: "Employee created" });
      queryClient.invalidateQueries({ queryKey: [API.employees.list.path, selectedCompany?.id] });
      setCreateEmployeeDialogOpen(false);
      createEmployeeForm.reset();
    },
    onError: showError("Save failed"),
  });
  return { editEmployeeMutation, createEmployeeMutation };
}
