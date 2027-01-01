// Extracted from ./FactoryEmployees.tsx to keep that module under the source-size cap.
import { useExistingRecordChangeAccess } from "@/hooks/useExistingRecordChangeAccess";
import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useLocation } from "wouter";
import { useToast } from "@/hooks/use-toast";
import { useCompany } from "@/contexts/CompanyContext";
import { companyQueryKey } from "@/lib/companyQueryScope";
import { factoryApiRequest } from "@/lib/factoryApi";

import { API } from "@/lib/api/endpoints";
import { readEmployeeDirectory } from "./readEmployeeDirectory";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryStaffCatalog } from "@/i18n/catalog/factory-staff";
import { useSaveAction } from "@/hooks/use-save-action";
import { serverReasonOnly } from "./serverReasonOnly";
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
  joinDate: "",
};

function readFactoryEmployeeDirectory(signal: AbortSignal) {
  return readEmployeeDirectory<Employee>(API.factory.employees.path, (path) => factoryApiRequest("GET", path), signal);
}

async function setEmployeeActive(id: number, active: boolean) {
  const res = await factoryApiRequest("PATCH", `/api/factory/employees/${id}`, { active });
  return res.json();
}

export function useFactoryEmployeesState() {
  const { t } = useModuleTranslation(factoryStaffCatalog);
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
  const employeeLists = [companyQueryKey(API.factory.employees.path, selectedCompany?.id)];
  const createMutation = useSaveAction({
    mutationFn: async (data: typeof formData) => {
      const res = await factoryApiRequest("POST", API.factory.employees.path, data);
      return res.json();
    },
    invalidate: employeeLists,
    success: t("factory-staff.employeeCreated"),
    onSaved: () => {
      setCreateOpen(false);
      setFormData({ ...emptyForm });
    },
    errorTitle: serverReasonOnly,
  });

  const updateMutation = useUpdateMutation(formData, recordChanges, selectedCompany, setEditingEmployee);

  const deactivateMutation = useSaveAction({
    mutationFn: async (id: number) => {
      if (!recordChanges.allowed) throw new Error(recordChanges.reason ?? "");
      return setEmployeeActive(id, false);
    },
    invalidate: employeeLists,
    success: { title: t("factory-staff.contractEnded"), description: t("factory-staff.employeeHasBeenDeactivated") },
    onSaved: () => setEndingContractEmployee(null),
    errorTitle: serverReasonOnly,
  });

  const reactivateMutation = useSaveAction({
    mutationFn: async (id: number) => {
      if (!recordChanges.allowed) throw new Error(recordChanges.reason ?? "");
      return setEmployeeActive(id, true);
    },
    invalidate: employeeLists,
    success: t("factory-staff.employeeReactivated"),
    errorTitle: serverReasonOnly,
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
  setEditingEmployee: React.Dispatch<React.SetStateAction<Employee | null>>
) {
  const { t } = useModuleTranslation(factoryStaffCatalog);
  return useSaveAction({
    mutationFn: async ({ id, data }: { id: number; data: Partial<typeof formData> }) => {
      if (!recordChanges.allowed) throw new Error(recordChanges.reason ?? "");
      const res = await factoryApiRequest("PATCH", `/api/factory/employees/${id}`, data);
      return res.json();
    },
    invalidate: (emp: Employee) => [
      companyQueryKey(API.factory.employees.path, selectedCompany?.id),
      companyQueryKey(API.factory.employees.path, selectedCompany?.id, emp.id),
    ],
    success: t("factory-staff.employeeUpdated"),
    onSaved: () => setEditingEmployee(null),
    errorTitle: serverReasonOnly,
  });
}
