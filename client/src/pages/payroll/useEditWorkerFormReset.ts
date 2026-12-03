// Extracted from ./usePayrollStateAndForms.ts: fills the edit-worker form when a worker is selected.
import { useEffect, useRef } from "react";
import type { UseFormReturn } from "react-hook-form";
import type { Employee } from "@shared/schema";
import type { WorkerFormData } from "./payrollSchemas";

function workerDetails(worker: Employee) {
  return {
    firstName: worker.firstName ?? "",
    lastName: worker.lastName ?? "",
    code: worker.code ?? "",
    department: worker.department ?? "",
    active: worker.active ?? true,
  };
}

function workerSalary(worker: Employee, rate: number | null | undefined) {
  const nativeSalary = worker.monthlySalaryZmw != null;
  return {
    monthlySalary: worker.monthlySalaryZmw ?? worker.monthlySalary ?? "",
    salaryCurrency: nativeSalary ? ("ZMW" as const) : ("USD" as const),
    salaryExchangeRate: nativeSalary && rate != null ? String(rate) : undefined,
  };
}

export function useEditWorkerFormReset(
  editWorkerForm: UseFormReturn<WorkerFormData>,
  selectedWorkerForEdit: Employee | null,
  exchangeRate: number | null | undefined
) {
  // The rate is read when a worker is selected, so a later rate refresh never resets edits in progress.
  const exchangeRateRef = useRef(exchangeRate);
  useEffect(() => {
    exchangeRateRef.current = exchangeRate;
  }, [exchangeRate]);
  useEffect(() => {
    const rate = exchangeRateRef.current;
    if (!selectedWorkerForEdit) return;
    editWorkerForm.reset({ ...workerDetails(selectedWorkerForEdit), ...workerSalary(selectedWorkerForEdit, rate) });
  }, [editWorkerForm, selectedWorkerForEdit]);
}
