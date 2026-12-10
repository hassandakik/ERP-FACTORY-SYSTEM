import { useEffect } from "react";
import type { UseFormReturn } from "react-hook-form";
import type { Employee } from "@shared/schema";
import { fetchEmployeeGroupMembers, fetchEmployeeRateRows } from "@/lib/api/payrollReads";
import type { BalePctRateDraft, BaleRateDraft } from "./payrollContracts";
import type { EmployeeFormData } from "./payrollSchemas";
import type { BaleRateResponse, EmployeeGroup } from "./payrollTypes";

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

/**
 * Fills the edit-employee dialog when an employee is opened: the saved details,
 * the employee's group, and the bale and bale-% rates (each its own endpoint).
 */
export function useEditEmployeeLoader({
  editingEmployee,
  editEmployeeForm,
  employeeGroups,
  setEditBaleRates,
  setEditBalePctRates,
}: {
  editingEmployee: Employee | null;
  editEmployeeForm: UseFormReturn<EmployeeFormData>;
  employeeGroups: EmployeeGroup[];
  setEditBaleRates: (rates: BaleRateDraft[]) => void;
  setEditBalePctRates: (rates: BalePctRateDraft[]) => void;
}) {
  // Pre-populate every editable employee field so opening the dialog never
  // replaces persisted values with react-hook-form defaults on save.
  useEffect(() => {
    if (!editingEmployee) return;
    let cancelled = false;

    editEmployeeForm.reset(employeeEditDefaults(editingEmployee));

    // Employee group membership lives in employee_group_members rather than on
    // the employees row. Resolve the selected employee's current group through
    // the existing group-members API so the edit dropdown reflects saved data.
    void Promise.all(
      employeeGroups.map(async (group) => {
        const members = await fetchEmployeeGroupMembers<{ employeeId?: number | null }>(group.id);
        return members?.some((member) => member.employeeId === editingEmployee.id) ? group.id : null;
      })
    )
      .then((groupIds) => {
        if (cancelled) return;
        const groupId = groupIds.find((value): value is number => value !== null);
        editEmployeeForm.setValue("employeeGroupId", groupId ? String(groupId) : "none");
      })
      .catch(() => {
        if (!cancelled) editEmployeeForm.setValue("employeeGroupId", "none");
      });

    fetchEmployeeRateRows<BaleRateResponse>(editingEmployee.id, "bale-rates")
      .then((rateRows) => {
        if (cancelled) return;
        setEditBaleRates(
          rateRows.map((rateRow) => ({
            locationId: String(rateRow.locationId),
            rate: String(rateRow.rate),
            sourceCompanyId: rateRow.sourceCompanyId ? String(rateRow.sourceCompanyId) : "",
          }))
        );
      })
      .catch(() => {
        if (!cancelled) setEditBaleRates([]);
      });

    fetchEmployeeRateRows<BaleRateResponse>(editingEmployee.id, "bale-pct-rates")
      .then((rateRows) => {
        if (cancelled) return;
        setEditBalePctRates(
          rateRows.map((rateRow) => ({
            locationId: String(rateRow.locationId),
            pct: String(rateRow.pct),
            sourceCompanyId: rateRow.sourceCompanyId ? String(rateRow.sourceCompanyId) : "",
          }))
        );
      })
      .catch(() => {
        if (!cancelled) setEditBalePctRates([]);
      });

    return () => {
      cancelled = true;
    };
  }, [editEmployeeForm, editingEmployee, employeeGroups, setEditBalePctRates, setEditBaleRates]);
}
