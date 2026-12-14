// Extracted from ./FactoryEmployeeDetail.tsx to keep that module under the source-size cap.
import type { ClientErrorLike } from "@/lib/clientError";
import { useMutation } from "@tanstack/react-query";
import { queryClient } from "@/lib/queryClient";
import { companyQueryKey } from "@/lib/companyQueryScope";
import { factoryApiRequest } from "@/lib/factoryApi";
import { useFactoryEmployeeDetailData } from "./useFactoryEmployeeDetailData";
import { API } from "@/lib/api/endpoints";

export function useFactoryEmployeeDetailState() {
  const factoryEmployeeDetailData = useFactoryEmployeeDetailData();
  const {
    wrapAdminAction,
    AdminDialog,
    isDeveloper,
    navigate,
    employeeId,
    toast,
    selectedCompany,
    recordChanges,
    formatDate,
    editOpen,
    setEditOpen,
    editForm,
    setEditForm,
    depositOpen,
    setDepositOpen,
    depositAmount,
    setDepositAmount,
    depositDate,
    setDepositDate,
    depositNotes,
    setDepositNotes,
    depositEffectiveDate,
    setDepositEffectiveDate,
    withdrawOpen,
    setWithdrawOpen,
    withdrawAmount,
    setWithdrawAmount,
    withdrawDate,
    setWithdrawDate,
    withdrawNotes,
    setWithdrawNotes,
    withdrawCashAccountId,
    setWithdrawCashAccountId,
    employee,
    empLoading,
    empError,
    statement,
    stmtLoading,
    stmtError,
    refetchStatement,
    cashAccounts,
    showAdvancesTab,
    showAttendanceTab,
    setRequestedTab,
    activeTab,
    exportBusy,
    statementRows,
    exportStatement,
    updateMutation,
  } = factoryEmployeeDetailData;

  const recalcMutation = useMutation({
    mutationFn: async () => {
      if (!recordChanges.allowed) throw new Error(recordChanges.reason ?? "");
      const res = await factoryApiRequest("POST", `/api/factory/employees/${employeeId}/recalculate-balance`);
      if (!res.ok) {
        const e = await res.json();
        throw new Error(e.message);
      }
      return res.json();
    },
    onSuccess: (data) => {
      void queryClient.invalidateQueries({
        queryKey: companyQueryKey(API.factory.employees.path, selectedCompany?.id, employeeId),
      });
      void queryClient.invalidateQueries({
        queryKey: companyQueryKey(API.factory.employees.path, selectedCompany?.id),
      });
      toast({ title: "Balance recalculated", description: `New balance: $${data.newBalance?.toFixed(2)}` });
    },
    onError: (e: ClientErrorLike) => {
      if (e?._handledGlobally) return;
      toast({ variant: "destructive", title: e.message });
    },
  });

  const depositMutation = useMutation({
    mutationFn: async () => {
      if (!recordChanges.allowed) throw new Error(recordChanges.reason ?? "");
      const res = await factoryApiRequest("POST", `/api/factory/employees/${employeeId}/deposit`, {
        amount: depositAmount,
        date: depositDate,
        notes: depositNotes,
        effectiveDate: depositEffectiveDate || null,
      });
      if (!res.ok) {
        const e = await res.json();
        throw new Error(e.message);
      }
      return res.json();
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({
        queryKey: companyQueryKey(API.factory.employees.path, selectedCompany?.id, employeeId),
      });
      void queryClient.invalidateQueries({
        queryKey: companyQueryKey(API.factory.employees.path, selectedCompany?.id, employeeId, "statement"),
      });
      void queryClient.invalidateQueries({
        queryKey: companyQueryKey(API.factory.employees.path, selectedCompany?.id),
      });
      toast({ title: "Deposit recorded" });
      setDepositOpen(false);
      setDepositAmount("");
      setDepositNotes("");
      setDepositEffectiveDate("");
    },
    onError: (e: ClientErrorLike) => {
      if (e?._handledGlobally) return;
      toast({ variant: "destructive", title: e.message });
    },
  });

  const withdrawMutation = useMutation({
    mutationFn: async () => {
      if (!recordChanges.allowed) throw new Error(recordChanges.reason ?? "");
      const res = await factoryApiRequest("POST", `/api/factory/employees/${employeeId}/withdraw`, {
        amount: withdrawAmount,
        date: withdrawDate,
        notes: withdrawNotes,
        cashAccountId: withdrawCashAccountId,
      });
      if (!res.ok) {
        const e = await res.json();
        throw new Error(e.message);
      }
      return res.json();
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({
        queryKey: companyQueryKey(API.factory.employees.path, selectedCompany?.id, employeeId),
      });
      void queryClient.invalidateQueries({
        queryKey: companyQueryKey(API.factory.employees.path, selectedCompany?.id, employeeId, "statement"),
      });
      void queryClient.invalidateQueries({
        queryKey: companyQueryKey(API.factory.employees.path, selectedCompany?.id),
      });
      toast({ title: "Withdrawal recorded" });
      setWithdrawOpen(false);
      setWithdrawAmount("");
      setWithdrawNotes("");
      setWithdrawCashAccountId("");
    },
    onError: (e: ClientErrorLike) => {
      if (e?._handledGlobally) return;
      toast({ variant: "destructive", title: e.message });
    },
  });
  return {
    activeTab,
    exportBusy,
    exportStatement,
    setRequestedTab,
    showAdvancesTab,
    showAttendanceTab,
    statementRows,
    stmtError,
    refetchStatement,
    AdminDialog,
    cashAccounts,
    depositAmount,
    depositDate,
    depositEffectiveDate,
    depositMutation,
    depositNotes,
    depositOpen,
    editForm,
    editOpen,
    empError,
    empLoading,
    employee,
    employeeId,
    formatDate,
    isDeveloper,
    navigate,
    recalcMutation,
    recordChanges,
    setDepositAmount,
    setDepositDate,
    setDepositEffectiveDate,
    setDepositNotes,
    setDepositOpen,
    setEditForm,
    setEditOpen,
    setWithdrawAmount,
    setWithdrawCashAccountId,
    setWithdrawDate,
    setWithdrawNotes,
    setWithdrawOpen,
    statement,
    stmtLoading,
    updateMutation,
    withdrawAmount,
    withdrawCashAccountId,
    withdrawDate,
    withdrawMutation,
    withdrawNotes,
    withdrawOpen,
    wrapAdminAction,
  };
}
