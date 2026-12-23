// Extracted from ./FactoryEmployeeDetail.tsx to keep that module under the source-size cap.
import type { ClientErrorLike } from "@/lib/clientError";
import { useMutation } from "@tanstack/react-query";
import { formatUsd } from "@/lib/moneyDisplay";
import { factoryApiRequest } from "@/lib/factoryApi";
import { useFactoryEmployeeDetailData } from "./useFactoryEmployeeDetailData";
import { invalidateFactoryEmployeeWithStatement } from "./factoryEmployeeDetailQueries";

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
    employee,
    empLoading,
    empError,
    refetchEmployee,
    statement,
    stmtLoading,
    stmtError,
    refetchStatement,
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
      invalidateFactoryEmployeeWithStatement(selectedCompany?.id, employeeId);
      toast({ title: "Balance recalculated", description: `New balance: ${formatUsd(data.newBalance, 2)}` });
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
    editForm,
    editOpen,
    empError,
    refetchEmployee,
    empLoading,
    employee,
    employeeId,
    formatDate,
    isDeveloper,
    navigate,
    recalcMutation,
    recordChanges,
    setEditForm,
    setEditOpen,
    statement,
    stmtLoading,
    updateMutation,
    wrapAdminAction,
  };
}
