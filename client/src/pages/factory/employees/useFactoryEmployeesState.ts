// Extracted from ./FactoryEmployees.tsx to keep that module under the source-size cap.
import { useExistingRecordChangeAccess } from "@/hooks/useExistingRecordChangeAccess";
import type { ClientErrorLike } from "@/lib/clientError";
import { useState } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { useLocation } from "wouter";
import { useToast } from "@/hooks/use-toast";
import { queryClient } from "@/lib/queryClient";
import { useCompany } from "@/contexts/CompanyContext";
import { companyQueryKey } from "@/lib/companyQueryScope";
import { factoryApiRequest } from "@/lib/factoryApi";
import { formatUsd } from "@/lib/moneyDisplay";

import { toIsoLocalDate } from "@/lib/format/dates";
import { API } from "@/lib/api/endpoints";
import { readEmployeeDirectory } from "./readEmployeeDirectory";
export interface Employee {
  id: number;
  code: string;
  firstName: string;
  lastName: string;
  phone: string | null;
  department: string | null;
  monthlySalary: string;
  currentBalance: string;
  totalDeposits: string;
  totalWithdrawals: string;
  active: boolean;
  joinDate: string;
  employeeType: string;
}

export const emptyForm = {
  firstName: "",
  lastName: "",
  code: "",
  department: "",
  phone: "",
  monthlySalary: "",
  joinDate: toIsoLocalDate(new Date()),
};

export function fmt(val: string | number | null | undefined) {
  const n = parseFloat(String(val || 0));
  if (Number.isNaN(n)) return formatUsd(0, 0);
  return n % 1 === 0 ? formatUsd(n, 0) : formatUsd(n, 2);
}

function invalidateEmployeeList(companyId: number | undefined) {
  void queryClient.invalidateQueries({ queryKey: companyQueryKey(API.factory.employees.path, companyId) });
}

function readFactoryEmployeeDirectory(signal: AbortSignal) {
  return readEmployeeDirectory<Employee>(API.factory.employees.path, (path) => factoryApiRequest("GET", path), signal);
}

async function setEmployeeActive(id: number, active: boolean, failureMessage: string) {
  const res = await factoryApiRequest("PATCH", `/api/factory/employees/${id}`, { active });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.message || failureMessage);
  }
  return res.json();
}

export function useFactoryEmployeesState() {
  const [, navigate] = useLocation();
  const { toast } = useToast();
  const { selectedCompany } = useCompany();
  const recordChanges = useExistingRecordChangeAccess();

  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("Active");
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [departmentFilter, setDepartmentFilter] = useState("all");
  const [exportBusy, setExportBusy] = useState(false);
  const [createOpen, setCreateOpen] = useState(false);
  const [editingEmployee, setEditingEmployee] = useState<Employee | null>(null);
  const [endingContractEmployee, setEndingContractEmployee] = useState<Employee | null>(null);
  const [formData, setFormData] = useState({ ...emptyForm });
  const [recalcConfirmOpen, setRecalcConfirmOpen] = useState(false);
  const [recalcResultOpen, setRecalcResultOpen] = useState(false);
  const [recalcResult, setRecalcResult] = useState<{
    updated: number;
    employees: Array<{ id: number; name: string; oldBalance: number; newBalance: number }>;
  } | null>(null);
  const {
    data: directory,
    isLoading,
    isError,
    isPlaceholderData,
    refetch,
  } = useQuery<{ rows: Employee[]; complete: boolean }>({
    // Keep completeness metadata separate from the shared array cache used by payroll pickers.
    queryKey: companyQueryKey(
      API.factory.employees.path,
      selectedCompany?.id,
      "directory",
      selectedCompany?.role ?? null
    ),
    placeholderData: () => undefined,
    enabled: Boolean(selectedCompany?.id),
    queryFn: ({ signal }) => readFactoryEmployeeDirectory(signal),
  });
  const employeesData = isPlaceholderData ? undefined : directory?.rows;
  const employees = employeesData ?? [];
  const employeeListComplete = !isError && !isPlaceholderData && directory?.complete === true;
  const employeeFilterScope = JSON.stringify([
    selectedCompany?.id,
    selectedCompany?.role,
    search,
    statusFilter,
    departmentFilter,
  ]);
  const createMutation = useMutation({
    mutationFn: async (data: typeof formData) => {
      const res = await factoryApiRequest("POST", API.factory.employees.path, data);
      if (!res.ok) {
        const err = await res.json();
        throw new Error(err.message || "Failed to create employee");
      }
      return res.json();
    },
    onSuccess: () => {
      invalidateEmployeeList(selectedCompany?.id);
      toast({ title: "Employee created" });
      setCreateOpen(false);
      setFormData({ ...emptyForm });
    },
    onError: (e: ClientErrorLike) => {
      if (e?._handledGlobally) return;
      toast({ variant: "destructive", title: e.message });
    },
  });

  const updateMutation = useUpdateMutation(formData, recordChanges, selectedCompany, toast, setEditingEmployee);

  const deactivateMutation = useMutation({
    mutationFn: async (id: number) => {
      if (!recordChanges.allowed) throw new Error(recordChanges.reason ?? "");
      return setEmployeeActive(id, false, "Failed to end contract");
    },
    onSuccess: () => {
      invalidateEmployeeList(selectedCompany?.id);
      toast({ title: "Contract ended", description: "Employee has been deactivated" });
      setEndingContractEmployee(null);
    },
    onError: (e: ClientErrorLike) => {
      if (e?._handledGlobally) return;
      toast({ variant: "destructive", title: e.message });
    },
  });

  const reactivateMutation = useMutation({
    mutationFn: async (id: number) => {
      if (!recordChanges.allowed) throw new Error(recordChanges.reason ?? "");
      return setEmployeeActive(id, true, "Failed to reactivate employee");
    },
    onSuccess: () => {
      invalidateEmployeeList(selectedCompany?.id);
      toast({ title: "Employee reactivated" });
    },
    onError: (e: ClientErrorLike) => {
      if (e?._handledGlobally) return;
      toast({ variant: "destructive", title: e.message });
    },
  });

  const recalcMutation = useMutation({
    mutationFn: async () => {
      if (!recordChanges.allowed) throw new Error(recordChanges.reason ?? "");
      const res = await factoryApiRequest("POST", "/api/factory/employees/recalculate-balances", {});
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        throw new Error(err.message || "Failed to recalculate balances");
      }
      return res.json();
    },
    onSuccess: (data) => {
      invalidateEmployeeList(selectedCompany?.id);
      setRecalcConfirmOpen(false);
      setRecalcResult(data);
      setRecalcResultOpen(true);
    },
    onError: (e: ClientErrorLike) => {
      if (e?._handledGlobally) return;
      toast({ variant: "destructive", title: "Recalculation failed", description: e.message });
    },
  });
  const departmentControls = { departmentFilter, filtersOpen, setDepartmentFilter, setFiltersOpen };
  return {
    ...departmentControls,
    exportBusy,
    setExportBusy,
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
  };
}

function useUpdateMutation(
  formData: {
    firstName: string;
    lastName: string;
    code: string;
    department: string;
    phone: string;
    monthlySalary: string;
    joinDate: string;
  },
  recordChanges: import("@/hooks/useExistingRecordChangeAccess").ExistingRecordChangeAccess,
  selectedCompany: ReturnType<typeof useCompany>["selectedCompany"],
  toast: ReturnType<typeof useToast>["toast"],
  setEditingEmployee: React.Dispatch<React.SetStateAction<Employee | null>>
) {
  return useMutation({
    mutationFn: async ({ id, data }: { id: number; data: Partial<typeof formData> }) => {
      if (!recordChanges.allowed) throw new Error(recordChanges.reason ?? "");
      const res = await factoryApiRequest("PATCH", `/api/factory/employees/${id}`, data);
      if (!res.ok) {
        const err = await res.json();
        throw new Error(err.message || "Failed to update employee");
      }
      return res.json();
    },
    onSuccess: (emp: Employee) => {
      invalidateEmployeeList(selectedCompany?.id);
      void queryClient.invalidateQueries({
        queryKey: companyQueryKey(API.factory.employees.path, selectedCompany?.id, emp.id),
      });
      toast({ title: "Employee updated" });
      setEditingEmployee(null);
    },
    onError: (e: ClientErrorLike) => {
      if (e?._handledGlobally) return;
      toast({ variant: "destructive", title: e.message });
    },
  });
}
