import type { ExistingRecordChangeAccess } from "@/hooks/useExistingRecordChangeAccess";
// Extracted from ./useFactoryWorkerDetailModel.tsx to keep that module under the source-size cap.
import { useWorkerAdvanceRepayment } from "../factoryadvancestab/useWorkerAdvanceRepayment";
import { useMutation } from "@tanstack/react-query";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { factoryApiRequest } from "@/lib/factoryApi";
import type { FactoryWorker } from "@shared/schema";
import { errorMessage } from "./useFactoryWorkerDetailModelTypes";
import { useFactoryWorkerDetailState } from "./useFactoryWorkerDetailState";
import { API } from "@/lib/api/endpoints";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryStaffCatalog } from "@/i18n/catalog/factory-staff";
import { saveErrorToast } from "@/lib/saveErrorToast";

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
  const createAdvanceMutation = useMutation({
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
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: [API.factory.workers.path] });
      toast({ title: t("factory-staff.advanceRecorded") });
      setAdvanceAmount("");
      setAdvanceNotes("");
      setAdvanceRepaymentType("salary_deduction");
      setAdvanceCashAccountId("");
      setShowAdvanceForm(false);
    },
    onError: saveErrorToast(toast, { title: t("factory-staff.saveFailed") }),
  });

  const repaymentMutation = useWorkerAdvanceRepayment(() => {
    setRepayAdvanceId(null);
    setRepayAmount("");
    setRepayNotes("");
    setRepayCashAccountId("");
  });

  const bulkRepayMutation = useMutation({
    mutationFn: async (data: {
      advances: { id: number; repaymentDate: string }[];
      cashAccountId?: number;
      notes?: string;
    }) => {
      if (!recordChanges.allowed) throw new Error(recordChanges.reason ?? "");
      const res = await apiRequest("POST", `/api/factory/workers/${workerId}/bulk-repay-advances`, data);
      return res.json();
    },
    onSuccess: (data) => {
      void queryClient.invalidateQueries({ queryKey: [API.factory.workers.path] });
      toast({
        title: t("factory-staff.advancesRepaid", { count: Number(data.count), count2: String(data.count) }),
        description: t("factory-staff.total2", { totalRepaid: String(data.totalRepaid.toFixed(2)) }),
      });
      setBulkRepayOpen(false);
      setBulkRepayCashAccountId("");
      setBulkRepayDates({});
    },
    onError: saveErrorToast(toast, { title: t("factory-staff.saveFailed") }),
  });

  const deleteAdvanceMutation = useMutation({
    mutationFn: createDeleteAdvanceRequest({ recordChanges }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: [API.factory.workers.path] });
      toast({ title: t("factory-staff.advanceDeleted") });
    },
    onError: saveErrorToast(toast, { title: t("factory-staff.deleteFailed") }),
  });

  const deleteDocMutation = useMutation({
    mutationFn: async (docId: number) => {
      if (!recordChanges.allowed) throw new Error(recordChanges.reason ?? "");
      const res = await apiRequest("DELETE", `/api/factory/workers/${workerId}/documents/${docId}`);
      return res.json();
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: [API.factory.workers.path] });
      toast({ title: t("factory-staff.documentDeleted") });
    },
    onError: saveErrorToast(toast, { title: t("factory-staff.deleteFailed") }),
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
      void queryClient.invalidateQueries({ queryKey: [API.factory.workers.path] });
      toast({ title: t("factory-staff.documentUploaded") });
    } catch (err: unknown) {
      toast({ title: t("factory-staff.uploadFailed"), description: errorMessage(err), variant: "destructive" });
    } finally {
      setUploadingDoc(false);
    }
  };

  const markPaidMutation = useMutation({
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
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: [API.factory.workers.path] });
      void queryClient.invalidateQueries({ queryKey: [API.factory.workers.path] });
      void queryClient.invalidateQueries({ queryKey: [API.factory.workers.path] });
      toast({ title: t("factory-staff.markedAsPaid") });
      setPayOpen(false);
      setPayTargetId(null);
      setPayCashAccountId("");
    },
    onError: saveErrorToast(toast, { title: t("factory-staff.updateFailed") }),
  });

  const fixAcctMutation = useMutation({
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
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: [API.factory.workers.path] });
      toast({ title: t("factory-staff.accountingEntryGenerated") });
      setFixAcctOpen(false);
      setFixAcctTargetId(null);
      setFixAcctCashId("");
    },
    onError: saveErrorToast(toast, { title: t("factory-staff.fixFailed") }),
  });

  const reactivateMutation = useMutation({
    mutationFn: async () => {
      if (!recordChanges.allowed) throw new Error(recordChanges.reason ?? "");
      const res = await factoryApiRequest("POST", `/api/factory/workers/${workerId}/reactivate`, {});
      return res.json();
    },
    onSuccess: (data: FactoryWorker) => {
      void queryClient.invalidateQueries({ queryKey: [API.factory.workers.path] });
      void queryClient.invalidateQueries({ queryKey: [API.factory.workers.path] });
      toast({
        title: t("factory-staff.workerReactivated"),
        description: t("factory-staff.isNowActiveAgain", { fullName: String(data.fullName) }),
      });
    },
    onError: saveErrorToast(toast, { title: t("factory-staff.updateFailed") }),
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
