// Extracted from ./usePayrollStateAndForms.ts: fills the edit-worker form when a worker is selected.
import { useEffect, useRef } from "react";
import type { UseFormReturn } from "react-hook-form";
import type { Employee } from "@shared/schema";
import type { WorkerFormData } from "./payrollSchemas";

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
    const nativeSalary = selectedWorkerForEdit.monthlySalaryZmw != null;
    editWorkerForm.reset({
      firstName: selectedWorkerForEdit.firstName ?? "",
      lastName: selectedWorkerForEdit.lastName ?? "",
      code: selectedWorkerForEdit.code ?? "",
      monthlySalary: selectedWorkerForEdit.monthlySalaryZmw ?? selectedWorkerForEdit.monthlySalary ?? "",
      salaryCurrency: nativeSalary ? "ZMW" : "USD",
      salaryExchangeRate: nativeSalary && rate != null ? String(rate) : undefined,
      department: selectedWorkerForEdit.department ?? "",
      active: selectedWorkerForEdit.active ?? true,
    });
  }, [editWorkerForm, selectedWorkerForEdit]);
}
