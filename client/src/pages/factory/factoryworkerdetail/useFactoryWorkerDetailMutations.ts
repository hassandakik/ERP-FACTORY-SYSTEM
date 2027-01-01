import type { ExistingRecordChangeAccess } from "@/hooks/useExistingRecordChangeAccess";
// Extracted from ./useFactoryWorkerDetailModel.tsx to keep that module under the source-size cap.
import { useWorkerAdvanceRepayment } from "../factoryadvancestab/useWorkerAdvanceRepayment";
import { useSaveAction } from "@/hooks/use-save-action";
import { apiRequest } from "@/lib/queryClient";
import { refreshLists } from "@/lib/refreshGroups";
import { factoryApiRequest } from "@/lib/factoryApi";
import type { FactoryWorker } from "@shared/schema";
import { errorMessage } from "./useFactoryWorkerDetailModelTypes";
import { useFactoryWorkerDetailState } from "./useFactoryWorkerDetailState";
import { API } from "@/lib/api/endpoints";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryStaffCatalog } from "@/i18n/catalog/factory-staff";
import { formatUsd } from "@/lib/moneyDisplay";

export function useFactoryWorkerDetailMutations({
  docInputRef,
  recordChanges,
  setAdvanceAmount,
  setAdvanceCashAccountId,
  setAdvanceNotes,
  setAdvanceRepaymentType,
  setBulkRepayCashAccountId,
  setBulkRepayDates,
  setBulkRepayOpen,
  setFixAcctCashId,
  setFixAcctOpen,
  setFixAcctTargetId,
  setPayCashAccountId,
  setPayOpen,
  setPayTargetId,
  setRepayAdvanceId,
  setRepayAmount,
  setRepayCashAccountId,
  setRepayNotes,
  setShowAdvanceForm,
  setUploadingDoc,
  toast,
  worker,
  workerId,
}: Pick<
  Awaited<ReturnType<typeof useFactoryWorkerDetailState>>,
  | "docInputRef"
  | "recordChanges"
  | "setAdvanceAmount"
  | "setAdvanceCashAccountId"
  | "setAdvanceNotes"
  | "setAdvanceRepaymentType"
  | "setBulkRepayCashAccountId"
  | "setBulkRepayDates"
  | "setBulkRepayOpen"
  | "setFixAcctCashId"
  | "setFixAcctOpen"
  | "setFixAcctTargetId"
  | "setPayCashAccountId"
  | "setPayOpen"
  | "setPayTargetId"
  | "setRepayAdvanceId"
  | "setRepayAmount"
  | "setRepayCashAccountId"
  | "setRepayNotes"
  | "setShowAdvanceForm"
  | "setUploadingDoc"
  | "toast"
  | "worker"
  | "workerId"
>) {
  const { t } = useModuleTranslation(factoryStaffCatalog);
  const createAdvanceMutation = useSaveAction({
    mutationFn: async (data: {
      advanceDate: string;
      amount: string;
      notes: string;
      repaymentType: string;
      cashAccountId?: number;
    }) => {
      if (!recordChanges.allowed) throw new Error(recordChanges.reason ?? "");
      const res = await apiRequest("POST", `/api/factory/workers/${workerId}/advances`, data);
      return res.json();
    },
    invalidate: [[API.factory.workers.path]],
    success: t("factory-staff.advanceRecorded"),
    onSaved: () => {
      setAdvanceAmount("");
      setAdvanceNotes("");
      setAdvanceRepaymentType("salary_deduction");
      setAdvanceCashAccountId("");
      setShowAdvanceForm(false);
    },
    errorTitle: t("factory-staff.saveFailed"),
  });

  const repaymentMutation = useWorkerAdvanceRepayment(() => {
    setRepayAdvanceId(null);
    setRepayAmount("");
    setRepayNotes("");
    setRepayCashAccountId("");
  });

  const bulkRepayMutation = useSaveAction({
    mutationFn: async (data: {
      advances: { id: number; repaymentDate: string }[];
      cashAccountId?: number;
      notes?: string;
    }) => {
      if (!recordChanges.allowed) throw new Error(recordChanges.reason ?? "");
      const res = await apiRequest("POST", `/api/factory/workers/${workerId}/bulk-repay-advances`, data);
      return res.json();
    },
    invalidate: [[API.factory.workers.path]],
    success: (data) => ({
      title: t("factory-staff.advancesRepaid", { count: Number(data.count), count2: String(data.count) }),
      description: t("factory-staff.total2", { totalRepaid: formatUsd(data.totalRepaid) }),
    }),
    onSaved: () => {
      setBulkRepayOpen(false);
      setBulkRepayCashAccountId("");
      setBulkRepayDates({});
    },
    errorTitle: t("factory-staff.saveFailed"),
  });

  const deleteAdvanceMutation = useSaveAction({
    mutationFn: createDeleteAdvanceRequest({ recordChanges }),
    invalidate: [[API.factory.workers.path]],
    success: t("factory-staff.advanceDeleted"),
    errorTitle: t("factory-staff.deleteFailed"),
  });

  const deleteDocMutation = useSaveAction({
    mutationFn: async (docId: number) => {
      if (!recordChanges.allowed) throw new Error(recordChanges.reason ?? "");
      const res = await apiRequest("DELETE", `/api/factory/workers/${workerId}/documents/${docId}`);
      return res.json();
    },
    invalidate: [[API.factory.workers.path]],
    success: t("factory-staff.documentDeleted"),
    errorTitle: t("factory-staff.deleteFailed"),
  });

  const handleDocUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !workerId || !recordChanges.allowed) return;
    if (docInputRef.current) docInputRef.current.value = "";
    setUploadingDoc(true);
    try {
      const fd = new FormData();
      fd.append("file", file);
      const res = await fetch(`/api/factory/workers/${workerId}/documents`, {
        method: "POST",
        body: fd,
        credentials: "include",
      });
      if (!res.ok) {
        const err = await res.json();
        throw new Error(err.message || t("factory-staff.uploadFailed"));
      }
      refreshLists([[API.factory.workers.path]]);
      toast({ title: t("factory-staff.documentUploaded") });
    } catch (err: unknown) {
      toast({ title: t("factory-staff.uploadFailed"), description: errorMessage(err), variant: "destructive" });
    } finally {
      setUploadingDoc(false);
    }
  };

  const markPaidMutation = useSaveAction({
    mutationFn: async ({ id, cashId }: { id: number; cashId: string }) => {
      if (!recordChanges.allowed) throw new Error(recordChanges.reason ?? "");
      const res = await apiRequest("PATCH", `/api/factory/payrolls/${id}/mark-paid`, {
        companyId: worker?.companyId,
        cashAccountId: cashId ? parseInt(cashId) : undefined,
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.message || t("factory-staff.failed"));
      return data;
    },
    invalidate: [[API.factory.workers.path], [API.factory.workers.path], [API.factory.workers.path]],
    success: t("factory-staff.markedAsPaid"),
    onSaved: () => {
      setPayOpen(false);
      setPayTargetId(null);
      setPayCashAccountId("");
    },
    errorTitle: t("factory-staff.updateFailed"),
  });

  const fixAcctMutation = useSaveAction({
    mutationFn: async ({ id, cashId }: { id: number; cashId: string }) => {
      if (!recordChanges.allowed) throw new Error(recordChanges.reason ?? "");
      const res = await apiRequest("PATCH", `/api/factory/payrolls/${id}/fix-accounting`, {
        companyId: worker?.companyId,
        cashAccountId: parseInt(cashId),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.message || t("factory-staff.failed"));
      return data;
    },
    invalidate: [[API.factory.workers.path]],
    success: t("factory-staff.accountingEntryGenerated"),
    onSaved: () => {
      setFixAcctOpen(false);
      setFixAcctTargetId(null);
      setFixAcctCashId("");
    },
    errorTitle: t("factory-staff.fixFailed"),
  });

  const reactivateMutation = useSaveAction({
    mutationFn: async () => {
      if (!recordChanges.allowed) throw new Error(recordChanges.reason ?? "");
      const res = await factoryApiRequest("POST", `/api/factory/workers/${workerId}/reactivate`, {});
      return res.json();
    },
    invalidate: [[API.factory.workers.path], [API.factory.workers.path]],
    success: (data: FactoryWorker) => ({
      title: t("factory-staff.workerReactivated"),
      description: t("factory-staff.isNowActiveAgain", { fullName: String(data.fullName) }),
    }),
    errorTitle: t("factory-staff.updateFailed"),
  });
  return {
    bulkRepayMutation,
    createAdvanceMutation,
    deleteAdvanceMutation,
    deleteDocMutation,
    fixAcctMutation,
    handleDocUpload,
    markPaidMutation,
    reactivateMutation,
    repaymentMutation,
  };
}

function createDeleteAdvanceRequest({ recordChanges }: { recordChanges: ExistingRecordChangeAccess }) {
  return async (advanceId: number) => {
    if (!recordChanges.allowed) throw new Error(recordChanges.reason ?? "");
    const res = await apiRequest("DELETE", `/api/factory/advances/${advanceId}`);
    return res.json();
  };
}
