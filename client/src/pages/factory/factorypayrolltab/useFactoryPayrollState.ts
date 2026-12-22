// Extracted from ./useFactoryPayrollDataModel.ts
import { hasRolePermission } from "@shared/accessControlV2RolePermissions";
import { projectionDates } from "./utils";
import { useState, useMemo } from "react";
import { useExistingRecordChangeAccess } from "@/hooks/useExistingRecordChangeAccess";
import { useCompany } from "@/contexts/CompanyContext";
import { companyQueryKey } from "@/lib/companyQueryScope";
import { captureCompanyReadSnapshot, assertCompanyReadSnapshot } from "@/lib/companyCacheScope";
import { useQuery } from "@tanstack/react-query";
import { useDateFormat } from "@/contexts/DateFormatContext";
import { useToast } from "@/hooks/use-toast";
import { apiRequest, getQueryFn } from "@/lib/queryClient";
import type { FactoryWorker } from "@shared/schema";
import type { AttendanceEntry, CashAccount, PayrollGroup, PayrollRecord, PreviewWorkerRow } from "./types";

import { toIsoLocalDate } from "@/lib/format/dates";
import { API } from "@/lib/api/endpoints";
const RUN_FORM_DEFAULTS = {
  frequency: "Monthly",
  useApprovedMachineHours: false,
  daysCount: "",
  bonusPerWorker: "",
  cashAccountId: "",
  targetAll: true,
  pickedWorkerIds: [] as number[],
  notes: "",
};

export function useFactoryPayrollState() {
  const { selectedCompany } = useCompany();
  const companyId = selectedCompany?.id;
  const { formatDisplayDate } = useDateFormat();
  const { toast } = useToast();
  const recordChanges = useExistingRecordChangeAccess();

  const [runOpen, setRunOpen] = useState(false);
  const [payOpen, setPayOpen] = useState(false);
  const [payTargetId, setPayTargetId] = useState<number | null>(null);
  const [payCashAccountId, setPayCashAccountId] = useState("");
  const [payPaymentDate, setPayPaymentDate] = useState(toIsoLocalDate(new Date()));
  const [selectedIds, setSelectedIds] = useState<Set<number>>(new Set());
  const [bulkPayOpen, setBulkPayOpen] = useState(false);
  const [bulkCashAccountId, setBulkCashAccountId] = useState("");
  const [bulkPaymentDate, setBulkPaymentDate] = useState(toIsoLocalDate(new Date()));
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
    ...RUN_FORM_DEFAULTS,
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

  const { data: currentUser } = useQuery<{ role?: string }>({ queryKey: [API.auth.me.path] });
  const isDeveloper = hasRolePermission(currentUser?.role, "system.developer");

  const { data: payrolls, isLoading } = useQuery<PayrollRecord[]>({
    queryKey: companyQueryKey("/api/factory/payrolls", companyId),
    enabled: !!companyId,
  });

  const { data: workers } = useQuery<FactoryWorker[]>({
    queryKey: companyQueryKey(API.factory.workers.path, companyId, "picker"),
    queryFn: (context) =>
      getQueryFn<FactoryWorker[]>({ on401: "throw" })({
        ...context,
        queryKey: ["/api/factory/workers?profile=picker"],
      }),
    enabled: !!companyId && runOpen,
  });

  const { data: cashAccounts } = useQuery<CashAccount[]>({
    queryKey: companyQueryKey("/api/factory/cash-accounts", companyId),
    enabled: !!companyId && (runOpen || payOpen || bulkPayOpen || fixAcctOpen),
    staleTime: 60_000,
    refetchOnWindowFocus: false,
  });

  const activeWorkers = useMemo(() => workers?.filter((w) => w.active) || [], [workers]);

  // Projection: auto-compute date range from selected period
  const projDates = useMemo(() => projectionDates(projectionPeriod), [projectionPeriod]);

  const { data: projectionTotal, isFetching: projectionFetching } = useQuery<number>({
    queryKey: companyQueryKey("/api/factory/payrolls", companyId, "projection", projDates.start, projDates.end),
    enabled: !!companyId,
    queryFn: async ({ signal }) => {
      const scope = captureCompanyReadSnapshot();
      assertCompanyReadSnapshot(scope);
      const res = await apiRequest("POST", "/api/factory/payrolls/preview?summary=1", {
        periodStart: projDates.start,
        periodEnd: projDates.end,
      });
      const summary: { net: number } = await res.json();
      assertCompanyReadSnapshot(scope);
      signal.throwIfAborted();
      return summary.net;
    },
    staleTime: 5 * 60 * 1000,
    placeholderData: (previous, query) => (query?.queryKey[1] === companyId ? previous : undefined),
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
    projectionTotal,
    projectionFetching,
  };
}
