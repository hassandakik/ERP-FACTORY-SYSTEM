import { useEffect, useRef, useState } from "react";
import { useForm, type UseFormReturn } from "react-hook-form";
import { useMutation } from "@tanstack/react-query";
import type { Employee } from "@shared/schema";
import { useCurrencyContext } from "@/contexts/CurrencyContext";
import { queryClient } from "@/lib/queryClient";
import { toIsoLocalDate } from "@/lib/format/dates";
import { API } from "@/lib/api/endpoints";
import type { PayrollActionEnv, PayrollMutation } from "./payrollContracts";
import type { WorkerFormData } from "./payrollSchemas";
import type { EmployeeDeleteConflict } from "./payrollTypes";
import { confirmAndDeleteEmployee, forceDeleteEmployee, salaryRateFields } from "./useEmployeeRecords";
import { payrollText as t, payrollText } from "@/i18n/catalog/payroll";

/** Edit-worker form values; the rate is the live rate when the edit opens. */
export function workerEditDefaults(worker: Employee, exchangeRate: number | string | null | undefined): WorkerFormData {
  return {
    firstName: worker.firstName ?? "",
    lastName: worker.lastName ?? "",
    code: worker.code ?? "",
    monthlySalary: worker.monthlySalaryZmw ?? worker.monthlySalary ?? "",
    salaryCurrency: worker.monthlySalaryZmw != null ? "ZMW" : "USD",
    salaryExchangeRate: worker.monthlySalaryZmw != null && exchangeRate != null ? String(exchangeRate) : undefined,
    department: worker.department ?? "",
    active: worker.active ?? true,
  };
}

/** New-worker and edit-worker dialogs and the force-delete confirmation. */
export interface WorkerRecordsController {
  newWorkerDialogOpen: boolean;
  setNewWorkerDialogOpen: (open: boolean) => void;
  newWorkerForm: UseFormReturn<WorkerFormData>;
  createWorkerMutation: PayrollMutation<WorkerFormData & { joinDate?: string }>;
  editWorkerDialogOpen: boolean;
  setEditWorkerDialogOpen: (open: boolean) => void;
  selectedWorkerForEdit: Employee | null;
  editWorkerForm: UseFormReturn<WorkerFormData>;
  updateWorkerMutation: PayrollMutation<WorkerFormData>;
  deleteWorkerConflict: EmployeeDeleteConflict | null;
  setDeleteWorkerConflict: (conflict: EmployeeDeleteConflict | null) => void;
  handleForceDeleteWorker: () => void;
}

/** Question before, and message after, a worker is deleted. */
const deleteWorkerTexts = (worker: Employee) => ({
  question: payrollText("payroll.deleteWorker2", {
    firstName: String(worker.firstName),
    lastName: String(worker.lastName),
  }),
  done: payrollText("payroll.workerDeleted"),
});

/** Worker master records: create, edit and delete. */
export function useWorkerRecords(env: PayrollActionEnv): {
  openNewWorker: () => void;
  openEditWorker: (worker: Employee) => void;
  deleteWorker: (worker: Employee) => void;
  controller: WorkerRecordsController;
} {
  const { exchangeRate } = useCurrencyContext();
  // Read the live rate when an edit opens without resetting an open edit form
  // every time the rate refreshes.
  const exchangeRateRef = useRef(exchangeRate);
  exchangeRateRef.current = exchangeRate;
  const [newWorkerDialogOpen, setNewWorkerDialogOpen] = useState(false);
  const [editWorkerDialogOpen, setEditWorkerDialogOpen] = useState(false);
  const [selectedWorkerForEdit, setSelectedWorkerForEdit] = useState<Employee | null>(null);
  const [deleteWorkerConflict, setDeleteWorkerConflict] = useState<EmployeeDeleteConflict | null>(null);
  const newWorkerForm = useForm<WorkerFormData>();
  const editWorkerForm = useForm<WorkerFormData>();

  useEffect(() => {
    if (selectedWorkerForEdit) {
      editWorkerForm.reset(workerEditDefaults(selectedWorkerForEdit, exchangeRateRef.current));
    }
  }, [editWorkerForm, selectedWorkerForEdit]);

  const invalidateEmployees = () =>
    queryClient.invalidateQueries({ queryKey: [API.employees.list.path, env.companyId] });

  const createWorkerMutation = useMutation({
    mutationFn: async (data: WorkerFormData & { joinDate?: string }) =>
      env.apiRequest("POST", API.employees.list.path, {
        ...data,
        ...salaryRateFields(data.salaryCurrency, exchangeRate),
        companyId: env.companyId,
        employeeType: "Worker",
        joinDate: data.joinDate || toIsoLocalDate(new Date()),
      }),
    onSuccess: () => {
      env.toast({ title: t("payroll.workerCreated") });
      void invalidateEmployees();
      setNewWorkerDialogOpen(false);
      newWorkerForm.reset();
    },
    onError: env.showError(payrollText("payroll.saveFailed")),
  });

  const updateWorkerMutation = useMutation({
    mutationFn: async (data: WorkerFormData) => {
      env.assertCanChangeRecords();
      if (!selectedWorkerForEdit) throw new Error(payrollText("payroll.noWorkerSelected"));
      return env.apiRequest("PATCH", `/api/employees/${selectedWorkerForEdit.id}`, {
        ...data,
        ...salaryRateFields(data.salaryCurrency, exchangeRate),
      });
    },
    onSuccess: () => {
      env.toast({ title: t("payroll.workerUpdated") });
      void queryClient.invalidateQueries({ queryKey: ["/api/worker-groups/with-members", env.companyId] });
      void queryClient.invalidateQueries({ queryKey: ["/api/payroll/employees-with-balances", env.companyId] });
      void invalidateEmployees();
      setEditWorkerDialogOpen(false);
    },
    onError: env.showError(payrollText("payroll.updateFailed")),
  });

  const deleteWorker = (worker: Employee) =>
    confirmAndDeleteEmployee(
      env,
      worker,
      deleteWorkerTexts(worker),
      () => void invalidateEmployees(),
      setDeleteWorkerConflict
    );

  const handleForceDeleteWorker = () =>
    forceDeleteEmployee(env, deleteWorkerConflict, payrollText("payroll.workerForceDeleted"), () => {
      void invalidateEmployees();
      setDeleteWorkerConflict(null);
    });

  return {
    openNewWorker: () => setNewWorkerDialogOpen(true),
    openEditWorker: (worker) => {
      setSelectedWorkerForEdit(worker);
      setEditWorkerDialogOpen(true);
    },
    deleteWorker: (worker) => void deleteWorker(worker),
    controller: {
      newWorkerDialogOpen,
      setNewWorkerDialogOpen,
      newWorkerForm,
      createWorkerMutation,
      editWorkerDialogOpen,
      setEditWorkerDialogOpen,
      selectedWorkerForEdit,
      editWorkerForm,
      updateWorkerMutation,
      deleteWorkerConflict,
      setDeleteWorkerConflict,
      handleForceDeleteWorker,
    },
  };
}
