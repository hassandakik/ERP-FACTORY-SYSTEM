// Extracted from ./usePayrollModel.tsx to keep that module under the source-size cap.
import { useMutation } from "@tanstack/react-query";
import { queryClient } from "@/lib/queryClient";
import type { BulkPaymentFormData } from "./payrollSchemas";
import { bulkPayWorkerLines } from "./payrollUtils";
import { usePayrollStateAndForms } from "./usePayrollStateAndForms";
import { usePayrollBonusAndBulkTransfers } from "./usePayrollBonusAndBulkTransfers";
import { API } from "@/lib/api/endpoints";

export function usePayrollBulkActions({
  allCompanyLocations,
  assertCanChangeRecords,
  balesRows,
  bonusDate,
  bonusNotes,
  bonusSalesCustomPct,
  bonusSalesPreview,
  bonusTab,
  bulkBonusAmounts,
  bulkBonusDate,
  bulkBonusNotes,
  bulkDepositAmounts,
  bulkDepositDate,
  bulkDepositNotes,
  bulkDepositSelections,
  bulkPaymentForm,
  bulkWithdrawalAccountId,
  bulkWithdrawalAccountType,
  bulkWithdrawalAmounts,
  bulkWithdrawalDate,
  bulkWithdrawalNotes,
  employeeStaff,
  locations,
  modeApiRequest,
  selectedCompany,
  selectedEmployee,
  selectedPayments,
  setBonusDialogOpen,
  setBulkBonusAmounts,
  setBulkBonusBreakdowns,
  setBulkBonusDialogOpen,
  setBulkBonusStep,
  setBulkDepositAmounts,
  setBulkDepositDialogOpen,
  setBulkDepositSelections,
  setBulkPaymentDialogOpen,
  setBulkWithdrawalAmounts,
  setBulkWithdrawalDialogOpen,
  setPendingBonuses,
  setWorkerOverrides,
  showError,
  toast,
  workerPayments,
}: Pick<
  Awaited<ReturnType<typeof usePayrollStateAndForms>>,
  | "allCompanyLocations"
  | "assertCanChangeRecords"
  | "balesRows"
  | "bonusDate"
  | "bonusNotes"
  | "bonusSalesCustomPct"
  | "bonusSalesPreview"
  | "bonusTab"
  | "bulkBonusAmounts"
  | "bulkBonusDate"
  | "bulkBonusNotes"
  | "bulkDepositAmounts"
  | "bulkDepositDate"
  | "bulkDepositNotes"
  | "bulkDepositSelections"
  | "bulkPaymentForm"
  | "bulkWithdrawalAccountId"
  | "bulkWithdrawalAccountType"
  | "bulkWithdrawalAmounts"
  | "bulkWithdrawalDate"
  | "bulkWithdrawalNotes"
  | "employeeStaff"
  | "locations"
  | "modeApiRequest"
  | "selectedCompany"
  | "selectedEmployee"
  | "selectedPayments"
  | "setBonusDialogOpen"
  | "setBulkBonusAmounts"
  | "setBulkBonusBreakdowns"
  | "setBulkBonusDialogOpen"
  | "setBulkBonusStep"
  | "setBulkDepositAmounts"
  | "setBulkDepositDialogOpen"
  | "setBulkDepositSelections"
  | "setBulkPaymentDialogOpen"
  | "setBulkWithdrawalAmounts"
  | "setBulkWithdrawalDialogOpen"
  | "setPendingBonuses"
  | "setWorkerOverrides"
  | "showError"
  | "toast"
  | "workerPayments"
>) {
  const {
    saveBonusToPending,
    submitSmartBonus,
    handleSelectAllEmployees,
    handleToggleEmployeeDeposit,
    validSelectedEmployees,
    bulkDepositTotal,
    bulkDepositMutation,
    bulkWithdrawalMutation,
  } = usePayrollBonusAndBulkTransfers({
    allCompanyLocations,
    assertCanChangeRecords,
    balesRows,
    bonusDate,
    bonusNotes,
    bonusSalesCustomPct,
    bonusSalesPreview,
    bonusTab,
    bulkDepositAmounts,
    bulkDepositDate,
    bulkDepositNotes,
    bulkDepositSelections,
    bulkWithdrawalAccountId,
    bulkWithdrawalAccountType,
    bulkWithdrawalAmounts,
    bulkWithdrawalDate,
    bulkWithdrawalNotes,
    employeeStaff,
    locations,
    modeApiRequest,
    selectedCompany,
    selectedEmployee,
    setBonusDialogOpen,
    setBulkDepositAmounts,
    setBulkDepositDialogOpen,
    setBulkDepositSelections,
    setBulkWithdrawalAmounts,
    setBulkWithdrawalDialogOpen,
    setPendingBonuses,
    showError,
    toast,
  });

  const bulkBonusMutation = useMutation({
    mutationFn: async () => {
      assertCanChangeRecords();
      const bonuses = Object.entries(bulkBonusAmounts)
        .filter(([, amt]) => parseFloat(amt) > 0)
        .map(([empId, amount]) => ({ employeeId: parseInt(empId), amount }));
      return modeApiRequest("POST", "/api/payroll/bulk-bonus-employees", {
        bonuses,
        date: bulkBonusDate,
        notes: bulkBonusNotes || "",
      });
    },
    onSuccess: () => {
      const count = Object.values(bulkBonusAmounts).filter((amt) => parseFloat(amt) > 0).length;
      toast({ title: "Saved", description: `Bonus deposited for ${count} employees` });
      queryClient.invalidateQueries({ queryKey: [API.employees.list.path, selectedCompany?.id] });
      setBulkBonusDialogOpen(false);
      setBulkBonusAmounts({});
      setBulkBonusBreakdowns({});
      setPendingBonuses({});
      setBulkBonusStep("edit");
    },
    onError: showError("Save failed"),
  });

  const bulkPaymentMutation = useMutation({
    mutationFn: async (data: BulkPaymentFormData) => {
      assertCanChangeRecords();
      const payments = bulkPayWorkerLines(selectedPayments, workerPayments).map(payment => ({
        ...payment,
        ...(selectedPayments.find(worker => worker.id === payment.employeeId)?.monthlySalaryZmw != null && !workerPayments[payment.employeeId]?.manuallyEdited ? { useNativeSalary: true } : {}),
      }));
      return modeApiRequest("POST", "/api/payroll/bulk-pay-workers", {
        payments,
        currency: data.currency,
        exchangeRate: data.exchangeRate,
        paymentAccountType: data.paymentAccountType,
        paymentAccountId: data.paymentAccountId,
        date: data.date,
        notes: data.notes || "",
      });
    },
    onSuccess: () => {
      toast({ title: "Saved", description: `Paid ${selectedPayments.length} workers` });
      queryClient.invalidateQueries({ queryKey: [API.employees.list.path, selectedCompany?.id] });
      setBulkPaymentDialogOpen(false);
      bulkPaymentForm.reset();
      setWorkerOverrides({});
    },
    onError: showError("Save failed"),
  });
  return {
    bulkBonusMutation,
    bulkDepositMutation,
    bulkDepositTotal,
    bulkPaymentMutation,
    bulkWithdrawalMutation,
    handleSelectAllEmployees,
    handleToggleEmployeeDeposit,
    saveBonusToPending,
    submitSmartBonus,
    validSelectedEmployees,
  };
}
