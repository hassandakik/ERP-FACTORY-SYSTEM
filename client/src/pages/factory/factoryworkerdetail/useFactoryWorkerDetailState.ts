// Extracted from ./useFactoryWorkerDetailModel.tsx to keep that module under the source-size cap.
import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { companyQueryKey } from "@/lib/companyQueryScope";
import type { PayrollRecord, WorkerStats, WorkerWithStats } from "./types";
import { useFactoryWorkerDetailContext } from "./useFactoryWorkerDetailContext";
import { useFactoryWorkerDetailTabVisibility } from "./useFactoryWorkerDetailTabVisibility";
import { useFactoryWorkerEndContractState } from "./useFactoryWorkerEndContractState";
import { useFactoryWorkerDetailRecords } from "./useFactoryWorkerDetailRecords";

import { toIsoLocalDate } from "@/lib/format/dates";
import { API } from "@/lib/api/endpoints";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryStaffCatalog, factoryStaffText } from "@/i18n/catalog/factory-staff";
export function useFactoryWorkerDetailState() {
  const { t } = useModuleTranslation(factoryStaffCatalog);
  const factoryWorkerDetailContext = useFactoryWorkerDetailContext();
  const {
    selectedCompany,
    wrapAdminAction,
    AdminDialog,
    navigate,
    params,
    workerId,
    toast,
    recordChanges,
    fileInputRef,
    docInputRef,
    uploadingDoc,
    setUploadingDoc,
    viewingDoc,
    setViewingDoc,
    currentUser,
    isDeveloper,
    tabSettings,
    myAccess,
  } = factoryWorkerDetailContext;
  const factoryWorkerDetailTabVisibility = useFactoryWorkerDetailTabVisibility({
    myAccess,
    selectedCompany,
    tabSettings,
  });
  const { hiddenTabs, showProfile, showStatement, showAdvances, showBales } = factoryWorkerDetailTabVisibility;
  const factoryWorkerEndContractState = useFactoryWorkerEndContractState({ tabSettings, hiddenTabs });
  const {
    showDocuments,
    showAttendance,
    formatDisplayDate,
    formatDate,
    endStep,
    setEndStep,
    endOpen,
    setEndOpen,
    endStart,
    setEndStart,
    endEnd,
    setEndEnd,
    endCalculating,
    setEndCalculating,
    endResult,
    setEndResult,
    endCashAccountId,
    setEndCashAccountId,
    endSubmitting,
    setEndSubmitting,
  } = factoryWorkerEndContractState;

  const [startDate, setStartDate] = useState("");
  const [endDate, setEndDate] = useState("");

  const [payOpen, setPayOpen] = useState(false);
  const [payTargetId, setPayTargetId] = useState<number | null>(null);
  const [payCashAccountId, setPayCashAccountId] = useState("");

  const [fixAcctOpen, setFixAcctOpen] = useState(false);
  const [fixAcctTargetId, setFixAcctTargetId] = useState<number | null>(null);
  const [fixAcctCashId, setFixAcctCashId] = useState("");

  const [detailPayrollId, setDetailPayrollId] = useState<number | null>(null);

  const [editOpen, setEditOpen] = useState(false);

  const [advanceDate, setAdvanceDate] = useState(toIsoLocalDate(new Date()));
  const [advanceAmount, setAdvanceAmount] = useState("");
  const [advanceNotes, setAdvanceNotes] = useState("");
  const [advanceRepaymentType, setAdvanceRepaymentType] = useState("salary_deduction");
  const [advanceCashAccountId, setAdvanceCashAccountId] = useState("");
  const [showAdvanceForm, setShowAdvanceForm] = useState(false);

  const [repayAdvanceId, setRepayAdvanceId] = useState<number | null>(null);
  const [repayDate, setRepayDate] = useState(toIsoLocalDate(new Date()));
  const [repayAmount, setRepayAmount] = useState("");
  const [repayCashAccountId, setRepayCashAccountId] = useState("");
  const [repayNotes, setRepayNotes] = useState("");
  const [expandedAdvanceId, setExpandedAdvanceId] = useState<number | null>(null);

  const [bulkRepayOpen, setBulkRepayOpen] = useState(false);
  const [bulkRepayCashAccountId, setBulkRepayCashAccountId] = useState("");
  const [bulkRepayDates, setBulkRepayDates] = useState<Record<number, string>>({});
  const [pendingDeleteDocId, setPendingDeleteDocId] = useState<number | null>(null);

  const getEndOfMonth = (dateStr: string): string => {
    const d = new Date(dateStr + "T00:00:00");
    const lastDay = new Date(d.getFullYear(), d.getMonth() + 1, 0);
    return toIsoLocalDate(lastDay);
  };

  const {
    data: worker,
    isLoading: workerLoading,
    error: workerError,
  } = useQuery<WorkerWithStats>({
    queryKey: companyQueryKey(API.factory.workers.path, selectedCompany?.id, workerId),
    queryFn: createQueryFn({ workerId, t }),
    enabled: !!workerId && Boolean(selectedCompany?.id),
  });

  const { data: stats, isLoading: statsLoading } = useQuery<WorkerStats>({
    queryKey: companyQueryKey(API.factory.workers.path, selectedCompany?.id, workerId, "stats"),
    queryFn: async () => {
      const res = await fetch(`/api/factory/workers/${workerId}/stats`, { credentials: "include" });
      if (!res.ok) throw new Error(t("factory-staff.failedToFetchStats"));
      return res.json();
    },
    enabled: !!workerId && Boolean(selectedCompany?.id),
  });

  const { data: payrolls, isLoading: payrollsLoading } = useQuery<PayrollRecord[]>({
    queryKey: companyQueryKey(API.factory.workers.path, selectedCompany?.id, workerId, "payrolls"),
    queryFn: async () => {
      const res = await fetch(`/api/factory/workers/${workerId}/payrolls`, { credentials: "include" });
      if (!res.ok) throw new Error(t("factory-staff.failedToFetchPayrolls"));
      return res.json();
    },
    enabled: !!workerId && Boolean(selectedCompany?.id),
  });

  const { data: payrollDetail, isLoading: payrollDetailLoading } = useQuery<{
    payroll: PayrollRecord & {
      presentDays: string;
      absentDays: string;
      totalWorkingDays: number;
      balesCount: number;
      kgProcessed: string;
      overtimePay: string;
      overtimeHours: string;
      deductions: string;
      transport: string;
      notes: string | null;
    };
    attendance: { id: number; attendanceDate: string; status: string; shift: string | null; notes: string | null }[];
  }>({
    queryKey: companyQueryKey("/api/factory/payrolls", selectedCompany?.id, detailPayrollId, "detail"),
    queryFn: async () => {
      const res = await fetch(`/api/factory/payrolls/${detailPayrollId}/detail`, { credentials: "include" });
      if (!res.ok) throw new Error(t("factory-staff.failedToFetchDetail"));
      return res.json();
    },
    enabled: detailPayrollId !== null && Boolean(selectedCompany?.id),
  });

  const baleQueryString = [startDate && `startDate=${startDate}`, endDate && `endDate=${endDate}`]
    .filter(Boolean)
    .join("&");
  const factoryWorkerDetailRecords = useFactoryWorkerDetailRecords(
    { selectedCompany, workerId },
    startDate,
    endDate,
    baleQueryString
  );
  const { bales, balesLoading, documents, docsLoading, workerAdvances, advancesLoading, cashAccounts } =
    factoryWorkerDetailRecords;
  return {
    AdminDialog,
    advanceAmount,
    advanceCashAccountId,
    advanceDate,
    advanceNotes,
    advanceRepaymentType,
    advancesLoading,
    baleQueryString,
    bales,
    balesLoading,
    bulkRepayCashAccountId,
    bulkRepayDates,
    bulkRepayOpen,
    cashAccounts,
    currentUser,
    detailPayrollId,
    docInputRef,
    docsLoading,
    documents,
    editOpen,
    endCalculating,
    endCashAccountId,
    endDate,
    endEnd,
    endOpen,
    endResult,
    endStart,
    endStep,
    endSubmitting,
    expandedAdvanceId,
    fileInputRef,
    fixAcctCashId,
    fixAcctOpen,
    fixAcctTargetId,
    formatDate,
    formatDisplayDate,
    getEndOfMonth,
    hiddenTabs,
    isDeveloper,
    myAccess,
    navigate,
    params,
    payCashAccountId,
    payOpen,
    payTargetId,
    payrollDetail,
    payrollDetailLoading,
    payrolls,
    payrollsLoading,
    pendingDeleteDocId,
    recordChanges,
    repayAdvanceId,
    repayAmount,
    repayCashAccountId,
    repayDate,
    repayNotes,
    setAdvanceAmount,
    setAdvanceCashAccountId,
    setAdvanceDate,
    setAdvanceNotes,
    setAdvanceRepaymentType,
    setBulkRepayCashAccountId,
    setBulkRepayDates,
    setBulkRepayOpen,
    setDetailPayrollId,
    setEditOpen,
    setEndCalculating,
    setEndCashAccountId,
    setEndDate,
    setEndEnd,
    setEndOpen,
    setEndResult,
    setEndStart,
    setEndStep,
    setEndSubmitting,
    setExpandedAdvanceId,
    setFixAcctCashId,
    setFixAcctOpen,
    setFixAcctTargetId,
    setPayCashAccountId,
    setPayOpen,
    setPayTargetId,
    setPendingDeleteDocId,
    setRepayAdvanceId,
    setRepayAmount,
    setRepayCashAccountId,
    setRepayDate,
    setRepayNotes,
    setShowAdvanceForm,
    setStartDate,
    setUploadingDoc,
    setViewingDoc,
    showAdvanceForm,
    showAdvances,
    showAttendance,
    showBales,
    showDocuments,
    showProfile,
    showStatement,
    startDate,
    stats,
    statsLoading,
    tabSettings,
    toast,
    uploadingDoc,
    viewingDoc,
    worker,
    workerAdvances,
    workerError,
    workerId,
    workerLoading,
    wrapAdminAction,
  };
}

function createQueryFn({ workerId, t }: { workerId: number | null; t: typeof factoryStaffText }) {
  return async () => {
    const res = await fetch(`/api/factory/workers/${workerId}`, { credentials: "include" });
    if (!res.ok) throw new Error(t("factory-staff.failedToFetchWorker"));
    return res.json();
  };
}
