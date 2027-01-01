import type { ExistingRecordChangeAccess } from "@/hooks/useExistingRecordChangeAccess";
// Extracted from ./FactoryEmployeeDetail.tsx to keep that module under the source-size cap.
import { formatUsd } from "@/lib/moneyDisplay";
import { factoryApiRequest } from "@/lib/factoryApi";
import { useFactoryEmployeeDetailData } from "./useFactoryEmployeeDetailData";
import { invalidateFactoryEmployeeWithStatement } from "./factoryEmployeeDetailQueries";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryStaffCatalog } from "@/i18n/catalog/factory-staff";
import { useSaveAction } from "@/hooks/use-save-action";
import { serverReasonOnly } from "../employees/serverReasonOnly";

export function useFactoryEmployeeDetailState() {
  const { t } = useModuleTranslation(factoryStaffCatalog);
  const factoryEmployeeDetailData = useFactoryEmployeeDetailData();
  const {
    wrapAdminAction,
    AdminDialog,
    isDeveloper,
    navigate,
    employeeId,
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

  const recalcMutation = useSaveAction({
    mutationFn: createRecalcRequest({ recordChanges, employeeId }),
    success: (data) => ({
      title: t("factory-staff.balanceRecalculated"),
      description: formatUsd(data.newBalance, 2),
    }),
    onSaved: () => invalidateFactoryEmployeeWithStatement(selectedCompany?.id, employeeId),
    errorTitle: serverReasonOnly,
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

function createRecalcRequest({
  recordChanges,
  employeeId,
}: {
  recordChanges: ExistingRecordChangeAccess;
  employeeId: number | null;
}) {
  return async () => {
    if (!recordChanges.allowed) throw new Error(recordChanges.reason ?? "");
    const res = await factoryApiRequest("POST", `/api/factory/employees/${employeeId}/recalculate-balance`);
    return res.json();
  };
}
