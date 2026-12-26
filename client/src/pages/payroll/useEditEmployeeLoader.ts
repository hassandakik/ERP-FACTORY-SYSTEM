import { type Dispatch, type SetStateAction, useEffect, useRef, useState } from "react";
import type { UseFormReturn } from "react-hook-form";
import type { Employee } from "@shared/schema";
import { fetchEmployeeGroupMembers, fetchEmployeeRateRows } from "@/lib/api/payrollReads";
import type { BalePctRateDraft, BaleRateDraft } from "./payrollContracts";
import type { EmployeeFormData } from "./payrollSchemas";
import type { BaleRateResponse, EmployeeGroup } from "./payrollTypes";
import { payrollText } from "@/i18n/catalog/payroll";

const optionalText = (value: string | number | null | undefined) =>
  value !== null && value !== undefined ? String(value) : "";

/** Edit-employee form values from the saved employee row. */
export function employeeEditDefaults(employee: Employee): EmployeeFormData {
  return {
    firstName: employee.firstName ?? "",
    lastName: employee.lastName ?? "",
    code: employee.code ?? "",
    monthlySalary: employee.monthlySalaryZmw ?? employee.monthlySalary ?? "0",
    salaryCurrency: employee.monthlySalaryZmw != null ? "ZMW" : "USD",
    department: employee.department ?? "",
    joinDate: employee.joinDate ? String(employee.joinDate).slice(0, 10) : "",
    active: employee.active ?? true,
    employeeGroupId: "none",
    salesBonusPct: optionalText(employee.salesBonusPct),
    salesBonusPctLocationId: optionalText(employee.salesBonusPctLocationId),
    salesBonusPctSourceCompanyId: optionalText(employee.salesBonusPctSourceCompanyId),
  };
}

/** The group the employee belongs to ("none" without one); membership lives in employee_group_members. */
async function loadEmployeeGroupId(employeeId: number, employeeGroups: EmployeeGroup[]): Promise<string> {
  const groupIds = await Promise.all(
    employeeGroups.map(async (group) => {
      const members = await fetchEmployeeGroupMembers<{ employeeId?: number | null }>(group.id);
      if (!members) throw new Error(payrollText("payroll.failedToFetchEmployee"));
      return members.some((member) => member.employeeId === employeeId) ? group.id : null;
    })
  );
  const groupId = groupIds.find((value): value is number => value !== null);
  return groupId ? String(groupId) : "none";
}

const rateRowKeys = (row: BaleRateResponse) => ({
  locationId: String(row.locationId),
  sourceCompanyId: row.sourceCompanyId ? String(row.sourceCompanyId) : "",
});

/**
 * Fills the edit-employee dialog when an employee is opened: the saved details,
 * the employee's group, and the bale and bale-% rates (each its own endpoint).
 * Saving replaces the group and both rate lists, so the editor may only be saved
 * once all of them have arrived (`true`); if one cannot be read, `onLoadFailed`
 * closes it instead of offering empty lists that would wipe the saved ones.
 */
export function useEditEmployeeLoader({
  editingEmployee,
  editEmployeeForm,
  employeeGroups,
  setEditBaleRates,
  setEditBalePctRates,
  onLoadFailed,
}: {
  editingEmployee: Employee | null;
  editEmployeeForm: UseFormReturn<EmployeeFormData>;
  employeeGroups: EmployeeGroup[];
  setEditBaleRates: Dispatch<SetStateAction<BaleRateDraft[]>>;
  setEditBalePctRates: Dispatch<SetStateAction<BalePctRateDraft[]>>;
  onLoadFailed: (error: unknown) => void;
}): boolean {
  const [loadedFor, setLoadedFor] = useState<Employee | null>(null);
  const loadFailed = useRef(onLoadFailed);
  loadFailed.current = onLoadFailed;

  useEffect(() => {
    setLoadedFor(null);
    if (!editingEmployee) return;
    // Never show the previous employee's rates while this one's load.
    setEditBaleRates((rows) => (rows.length > 0 ? [] : rows));
    setEditBalePctRates((rows) => (rows.length > 0 ? [] : rows));
    let cancelled = false;

    // Pre-populate every editable employee field so opening the dialog never
    // replaces persisted values with react-hook-form defaults on save.
    editEmployeeForm.reset(employeeEditDefaults(editingEmployee));

    Promise.all([
      loadEmployeeGroupId(editingEmployee.id, employeeGroups),
      fetchEmployeeRateRows<BaleRateResponse>(editingEmployee.id, "bale-rates"),
      fetchEmployeeRateRows<BaleRateResponse>(editingEmployee.id, "bale-pct-rates"),
    ])
      .then(([groupId, rates, pctRates]) => {
        if (cancelled) return;
        editEmployeeForm.setValue("employeeGroupId", groupId);
        setEditBaleRates(rates.map((row) => ({ ...rateRowKeys(row), rate: String(row.rate) })));
        setEditBalePctRates(pctRates.map((row) => ({ ...rateRowKeys(row), pct: String(row.pct) })));
        setLoadedFor(editingEmployee);
      })
      .catch((error: unknown) => {
        if (!cancelled) loadFailed.current(error);
      });

    return () => {
      cancelled = true;
    };
  }, [editEmployeeForm, editingEmployee, employeeGroups, setEditBalePctRates, setEditBaleRates]);

  return editingEmployee !== null && loadedFor === editingEmployee;
}
