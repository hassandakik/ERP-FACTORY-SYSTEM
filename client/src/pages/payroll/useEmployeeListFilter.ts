import { useMemo, useState } from "react";
import type { PayrollEmployee } from "./payrollContracts";

/** Search text and Active / Inactive / All status for the Employees tab (kept across tab switches). */
export interface EmployeeListFilter {
  empSearch: string;
  setEmpSearch: (search: string) => void;
  empStatusFilter: string;
  setEmpStatusFilter: (status: string) => void;
  filteredEmployeeStaff: PayrollEmployee[];
}

export function filterEmployees(employees: PayrollEmployee[], search: string, status: string): PayrollEmployee[] {
  const needle = search.toLowerCase();
  return employees.filter((emp) => {
    const matchesSearch =
      `${emp.firstName} ${emp.lastName}`.toLowerCase().includes(needle) ||
      (emp.code && emp.code.toLowerCase().includes(needle));
    const matchesStatus = status === "All" ? true : status === "Active" ? emp.active !== false : emp.active === false;
    return matchesSearch && matchesStatus;
  });
}

export function useEmployeeListFilter(employeeStaff: PayrollEmployee[]): EmployeeListFilter {
  const [empSearch, setEmpSearch] = useState("");
  const [empStatusFilter, setEmpStatusFilter] = useState("Active");
  const filteredEmployeeStaff = useMemo(
    () => filterEmployees(employeeStaff, empSearch, empStatusFilter),
    [employeeStaff, empSearch, empStatusFilter]
  );
  return { empSearch, setEmpSearch, empStatusFilter, setEmpStatusFilter, filteredEmployeeStaff };
}
