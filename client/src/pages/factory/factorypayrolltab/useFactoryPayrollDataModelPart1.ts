// Extracted from ./useFactoryPayrollDataModel.ts
import { useState, useMemo } from "react";
import { useExistingRecordChangeAccess } from "@/hooks/useExistingRecordChangeAccess";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { useDateFormat } from "@/contexts/DateFormatContext";
import { useToast } from "@/hooks/use-toast";
import { apiRequest } from "@/lib/queryClient";
import type { FactoryWorker } from "@shared/schema";
import type { AttendanceEntry, CashAccount, PayrollGroup, PayrollRecord, PreviewWorkerRow } from "./types";

export function useFactoryPayrollDataModelPart1() {
  const { formatDisplayDate } = useDateFormat();
  const { toast } = useToast();
  const recordChanges = useExistingRecordChangeAccess();

  const [runOpen, setRunOpen] = useState(false);
  const [payOpen, setPayOpen] = useState(false);
  const [payTargetId, setPayTargetId] = useState<number | null>(null);
  const [payCashAccountId, setPayCashAccountId] = useState("");
  const [payPaymentDate, setPayPaymentDate] = useState(new Date().toLocaleDateString("en-CA"));
  const [selectedIds, setSelectedIds] = useState<Set<number>>(new Set());
  const [bulkPayOpen, setBulkPayOpen] = useState(false);
  const [bulkCashAccountId, setBulkCashAccountId] = useState("");
  const [bulkPaymentDate, setBulkPaymentDate] = useState(new Date().toLocaleDateString("en-CA"));
  const [deleteTargetId, setDeleteTargetId] = useState<number | null>(null);
  const [undoTargetId, setUndoTargetId] = useState<number | null>(null);
  const [deleteBatchGroup, setDeleteBatchGroup] = useState<PayrollGroup | null>(null);
  const [showCompletedBatches, setShowCompletedBatches] = useState(false);
  const [projectionPeriod, setProjectionPeriod] = useState<"daily" | "weekly" | "biweekly" | "monthly">("monthly");
  const [repairOpen, setRepairOpen] = useState(false);
  const [repairResult, setRepairResult] = useState<{
    deletedPayrollVouchers: number;
    deletedAdvanceVouchers: number;
    total: number;
  } | null>(null);
  const [fixAcctOpen, setFixAcctOpen] = useState(false);
  const [fixAcctTargetId, setFixAcctTargetId] = useState<number | null>(null);
  const [fixAcctCashId, setFixAcctCashId] = useState("");
  const [expandedGroups, setExpandedGroups] = useState<Set<string>>(new Set());

  // Post-pay PDF state
  const [paidPayrollIds, setPaidPayrollIds] = useState<number[]>([]);
  const [printSummaryOpen, setPrintSummaryOpen] = useState(false);

  const _now = new Date();
  // Use local date parts to avoid UTC-offset stripping a day (e.g. UTC+3 midnight → previous UTC day)
  const _pad = (n: number) => String(n).padStart(2, "0");
  const _lastDayLocal = new Date(_now.getFullYear(), _now.getMonth() + 1, 0);
  const _lastDayOfMonth = `${_lastDayLocal.getFullYear()}-${_pad(_lastDayLocal.getMonth() + 1)}-${_pad(_lastDayLocal.getDate())}`;
  const _periodStartLocal = `${_now.getFullYear()}-${_pad(_now.getMonth() + 1)}-01`;

  const [runForm, setRunForm] = useState({
    periodStart: _periodStartLocal,
    periodEnd: _lastDayOfMonth,
    frequency: "Monthly",
    daysCount: "",
    bonusPerWorker: "",
    cashAccountId: "",
    targetAll: true,
    pickedWorkerIds: [] as number[],
    notes: "",
  });

  const [previewOpen, setPreviewOpen] = useState(false);
  const [previewRows, setPreviewRows] = useState<PreviewWorkerRow[]>([]);
  // advanceOverrides: workerId → approved deduction amount (string for input binding)
  const [advanceOverrides, setAdvanceOverrides] = useState<Record<number, string>>({});
  const [transportOverrides, setTransportOverrides] = useState<Record<number, string>>({});
  const [expandedAdvanceWorkers, setExpandedAdvanceWorkers] = useState<Set<number>>(new Set());
  const [attendanceDetail, setAttendanceDetail] = useState<{
    name: string;
    presentDates: AttendanceEntry[];
    absentDates: AttendanceEntry[];
    halfDayDates: AttendanceEntry[];
  } | null>(null);

  const { data: currentUser } = useQuery<{ role?: string }>({ queryKey: ["/api/auth/me"] });
  const isDeveloper = currentUser?.role === "Developer";

  const { data: payrolls, isLoading } = useQuery<PayrollRecord[]>({
    queryKey: ["/api/factory/payrolls"],
    queryFn: async () => {
      const res = await fetch("/api/factory/payrolls", { credentials: "include" });
      return res.json();
    },
  });

  const { data: workers } = useQuery<FactoryWorker[]>({
    queryKey: ["/api/factory/workers"],
    queryFn: async () => {
      const res = await fetch("/api/factory/workers", { credentials: "include" });
      return res.json();
    },
  });

  const { data: cashAccounts } = useQuery<CashAccount[]>({
    queryKey: ["/api/factory/cash-accounts"],
    queryFn: async () => {
      const res = await fetch("/api/factory/cash-accounts", { credentials: "include" });
      return res.json();
    },
    staleTime: 60_000,
    refetchOnWindowFocus: false,
  });

  const activeWorkers = useMemo(() => workers?.filter((w) => w.active) || [], [workers]);

  // Projection: auto-compute date range from selected period
  const projDates = useMemo(() => {
    const now = new Date();
    const pad = (n: number) => String(n).padStart(2, "0");
    const fmtD = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
    if (projectionPeriod === "daily") {
      const t = fmtD(now);
      return { start: t, end: t };
    }
    if (projectionPeriod === "weekly") {
      const s = new Date(now);
      s.setDate(now.getDate() - 6);
      return { start: fmtD(s), end: fmtD(now) };
    }
    if (projectionPeriod === "biweekly") {
      const s = new Date(now);
      s.setDate(now.getDate() - 13);
      return { start: fmtD(s), end: fmtD(now) };
    }
    // monthly — first to last of current month
    const first = new Date(now.getFullYear(), now.getMonth(), 1);
    const last = new Date(now.getFullYear(), now.getMonth() + 1, 0);
    return { start: fmtD(first), end: fmtD(last) };
  }, [projectionPeriod]);

  const { data: projectionRows, isFetching: projectionFetching } = useQuery<PreviewWorkerRow[]>({
    queryKey: ["/api/factory/payrolls/preview/projection", projDates.start, projDates.end],
    queryFn: async () => {
      const res = await apiRequest("POST", "/api/factory/payrolls/preview", {
        periodStart: projDates.start,
        periodEnd: projDates.end,
      });
      if (!res.ok) return [];
      return res.json();
    },
    staleTime: 5 * 60 * 1000,
    // Keep the last valid projection visible during background refreshes or period changes.
    // Never clear it to a loading placeholder after a successful response.
    placeholderData: keepPreviousData,
    refetchOnWindowFocus: false,
  });
  return {
    formatDisplayDate,
    toast,
    recordChanges,
    runOpen,
    setRunOpen,
    payOpen,
    setPayOpen,
    payTargetId,
    setPayTargetId,
    payCashAccountId,
    setPayCashAccountId,
    payPaymentDate,
    setPayPaymentDate,
    selectedIds,
    setSelectedIds,
    bulkPayOpen,
    setBulkPayOpen,
    bulkCashAccountId,
    setBulkCashAccountId,
    bulkPaymentDate,
    setBulkPaymentDate,
    deleteTargetId,
    setDeleteTargetId,
    undoTargetId,
    setUndoTargetId,
    deleteBatchGroup,
    setDeleteBatchGroup,
    showCompletedBatches,
    setShowCompletedBatches,
    projectionPeriod,
    setProjectionPeriod,
    repairOpen,
    setRepairOpen,
    repairResult,
    setRepairResult,
    fixAcctOpen,
    setFixAcctOpen,
    fixAcctTargetId,
    setFixAcctTargetId,
    fixAcctCashId,
    setFixAcctCashId,
    expandedGroups,
    setExpandedGroups,
    paidPayrollIds,
    setPaidPayrollIds,
    printSummaryOpen,
    setPrintSummaryOpen,
    _now,
    _pad,
    _lastDayLocal,
    _lastDayOfMonth,
    _periodStartLocal,
    runForm,
    setRunForm,
    previewOpen,
    setPreviewOpen,
    previewRows,
    setPreviewRows,
    advanceOverrides,
    setAdvanceOverrides,
    transportOverrides,
    setTransportOverrides,
    expandedAdvanceWorkers,
    setExpandedAdvanceWorkers,
    attendanceDetail,
    setAttendanceDetail,
    currentUser,
    isDeveloper,
    payrolls,
    isLoading,
    workers,
    cashAccounts,
    activeWorkers,
    projDates,
    projectionRows,
    projectionFetching,
  };
}
