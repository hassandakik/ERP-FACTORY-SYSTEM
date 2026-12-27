import type { Dispatch, SetStateAction } from "react";
import type { WorkerWithStats } from "@/pages/factory/factory-worker-detail/types";
// Extracted from ./useFactoryWorkerDetailModel.tsx to keep that module under the source-size cap.
import { formatUsdOrZero } from "@/lib/moneyDisplay";
import { queryClient } from "@/lib/queryClient";
import { factoryApiRequest } from "@/lib/factoryApi";
import { errorMessage } from "./useFactoryWorkerDetailModelTypes";
import { useFactoryWorkerDetailState } from "./useFactoryWorkerDetailState";

import { toIsoLocalDate } from "@/lib/format/dates";
import { API } from "@/lib/api/endpoints";
import { factoryStaffText } from "@/i18n/catalog/factory-staff";
export function useFactoryWorkerDetailSettlement({
  endCashAccountId,
  endEnd,
  endResult,
  endStart,
  fileInputRef,
  payrolls,
  recordChanges,
  setEndCalculating,
  setEndCashAccountId,
  setEndEnd,
  setEndOpen,
  setEndResult,
  setEndStart,
  setEndStep,
  setEndSubmitting,
  toast,
  worker,
  workerAdvances,
  workerId,
}: Pick<
  Awaited<ReturnType<typeof useFactoryWorkerDetailState>>,
  | "endCashAccountId"
  | "endEnd"
  | "endResult"
  | "endStart"
  | "fileInputRef"
  | "payrolls"
  | "recordChanges"
  | "setEndCalculating"
  | "setEndCashAccountId"
  | "setEndEnd"
  | "setEndOpen"
  | "setEndResult"
  | "setEndStart"
  | "setEndStep"
  | "setEndSubmitting"
  | "toast"
  | "worker"
  | "workerAdvances"
  | "workerId"
>) {
  const handlePhotoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !workerId || !recordChanges.allowed) return;
    const fd = new FormData();
    fd.append("photo", file);
    try {
      const res = await fetch(`/api/factory/workers/${workerId}/photo`, {
        method: "POST",
        body: fd,
        credentials: "include",
      });
      if (!res.ok) {
        const err = await res.json();
        throw new Error(err.message || factoryStaffText("factory-staff.uploadFailed"));
      }
      void queryClient.invalidateQueries({ queryKey: [API.factory.workers.path] });
      toast({ title: factoryStaffText("factory-staff.photoUpdated") });
    } catch (err: unknown) {
      toast({
        title: factoryStaffText("factory-staff.photoUploadFailed"),
        description: errorMessage(err),
        variant: "destructive",
      });
    }
    if (fileInputRef.current) fileInputRef.current.value = "";
  };

  const openEndContract = createOpenEndContract({
    worker,
    setEndStep,
    setEndResult,
    setEndCashAccountId,
    setEndStart,
    setEndEnd,
    setEndOpen,
  });

  const handleCalculate = async () => {
    if (!worker || !endStart || !endEnd) return;
    if (!navigator.onLine) {
      toast({
        title: factoryStaffText("factory-staff.notAvailableOffline"),
        description: factoryStaffText("factory-staff.settleAndEndRequires"),
        variant: "destructive",
      });
      return;
    }
    setEndCalculating(true);
    try {
      const res = await factoryApiRequest("POST", `/api/factory/workers/${workerId}/settle-and-end`, {
        companyId: worker.companyId,
        startDate: endStart,
        endDate: endEnd,
        dryRun: true,
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.message || factoryStaffText("factory-staff.calculationFailed"));
      setEndResult(data);
      setEndStep(2);
    } catch (err: unknown) {
      toast({
        title: factoryStaffText("factory-staff.previewFailed"),
        description: errorMessage(err),
        variant: "destructive",
      });
    } finally {
      setEndCalculating(false);
    }
  };

  const handleEndContract = async (payNow: boolean) => {
    if (!worker || !recordChanges.allowed) return;
    if (!navigator.onLine) {
      toast({
        title: factoryStaffText("factory-staff.notAvailableOffline"),
        description: factoryStaffText("factory-staff.settleAndEndRequires"),
        variant: "destructive",
      });
      return;
    }
    setEndSubmitting(true);
    try {
      const res = await factoryApiRequest("POST", `/api/factory/workers/${workerId}/settle-and-end`, {
        companyId: worker.companyId,
        startDate: endStart,
        endDate: endEnd,
        payNow,
        cashAccountId: payNow ? endCashAccountId : undefined,
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.message || factoryStaffText("factory-staff.failedToEndContract"));
      void queryClient.invalidateQueries({ queryKey: [API.factory.workers.path] });
      toast({
        title: factoryStaffText("factory-staff.contractEnded"),
        description: payNow
          ? factoryStaffText("factory-staff.paid3", { balance: String(formatUsdOrZero(data.balance)) })
          : factoryStaffText("factory-staff.balanceRecordedAsPending"),
      });
      setEndOpen(false);
    } catch (err: unknown) {
      toast({
        title: factoryStaffText("factory-staff.settlementFailed"),
        description: errorMessage(err),
        variant: "destructive",
      });
    } finally {
      setEndSubmitting(false);
    }
  };

  const handleSkipAndEnd = async () => {
    if (!worker || !recordChanges.allowed) return;
    if (!navigator.onLine) {
      toast({
        title: factoryStaffText("factory-staff.notAvailableOffline"),
        description: factoryStaffText("factory-staff.requiresAConnection"),
        variant: "destructive",
      });
      return;
    }
    setEndSubmitting(true);
    try {
      const today = toIsoLocalDate(new Date());
      const res = await factoryApiRequest("POST", `/api/factory/workers/${workerId}/settle-and-end`, {
        companyId: worker.companyId,
        endDate: endEnd || today,
        skipSettlement: true,
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.message || factoryStaffText("factory-staff.failedToEndContract"));
      void queryClient.invalidateQueries({ queryKey: [API.factory.workers.path] });
      toast({
        title: factoryStaffText("factory-staff.contractEnded"),
        description: factoryStaffText("factory-staff.workerDeactivatedNoSettlement"),
      });
      setEndOpen(false);
    } catch (err: unknown) {
      toast({
        title: factoryStaffText("factory-staff.updateFailed"),
        description: errorMessage(err),
        variant: "destructive",
      });
    } finally {
      setEndSubmitting(false);
    }
  };

  const totals = workerPayTotals(payrolls, workerAdvances, endResult);
  return {
    ...totals,
    handleCalculate,
    handleEndContract,
    handlePhotoUpload,
    handleSkipAndEnd,
    openEndContract,
  };
}

type SettlementState = Awaited<ReturnType<typeof useFactoryWorkerDetailState>>;

/** What the worker was paid, is still owed and still owes, from payrolls and advances. */
function workerPayTotals(
  payrolls: SettlementState["payrolls"],
  workerAdvances: SettlementState["workerAdvances"],
  endResult: SettlementState["endResult"]
) {
  const payrollBalance = endResult ? parseFloat(endResult.balance) : 0;
  const totalPaidSalary =
    payrolls?.filter((p) => p.status === "PAID").reduce((s, p) => s + parseFloat(p.netSalary || "0"), 0) ?? 0;
  const totalPaidBonuses =
    payrolls?.filter((p) => p.status === "PAID").reduce((s, p) => s + parseFloat(p.bonuses || "0"), 0) ?? 0;
  const totalAdvancesGiven = workerAdvances?.reduce((s, a) => s + parseFloat(a.amount || "0"), 0) ?? 0;
  const totalPaid = totalPaidSalary;
  const totalPending =
    payrolls?.filter((p) => p.status !== "PAID").reduce((s, p) => s + parseFloat(p.netSalary || "0"), 0) ?? 0;
  const advancesLeft = (workerAdvances || [])
    .filter((a) => !a.fullyPaid)
    .reduce((s, a) => s + parseFloat(a.remainingBalance || "0"), 0);
  // netSalary already has advance deductions baked in, so subtract only the REMAINING advance balance to avoid double-counting
  const netBalance = totalPaidSalary + totalPaidBonuses - advancesLeft;
  return {
    advancesLeft,
    netBalance,
    payrollBalance,
    totalAdvancesGiven,
    totalPaid,
    totalPaidBonuses,
    totalPaidSalary,
    totalPending,
  };
}

function createOpenEndContract({
  worker,
  setEndStep,
  setEndResult,
  setEndCashAccountId,
  setEndStart,
  setEndEnd,
  setEndOpen,
}: {
  worker: WorkerWithStats | undefined;
  setEndStep: Dispatch<SetStateAction<2 | 1>>;
  setEndResult: Dispatch<SetStateAction<{ earned: string; paid: string; advances: string; balance: string } | null>>;
  setEndCashAccountId: Dispatch<SetStateAction<string>>;
  setEndStart: Dispatch<SetStateAction<string>>;
  setEndEnd: Dispatch<SetStateAction<string>>;
  setEndOpen: Dispatch<SetStateAction<boolean>>;
}) {
  return () => {
    if (!worker) return;
    setEndStep(1);
    setEndResult(null);
    setEndCashAccountId("");
    const today = toIsoLocalDate(new Date());
    const firstOfMonth = today.slice(0, 7) + "-01";
    setEndStart(worker.contractStartDate || worker.dateJoined || firstOfMonth);
    setEndEnd(today);
    setEndOpen(true);
  };
}
