// Extracted from ./FactoryWorkerAttendanceReport.tsx to keep that module under the source-size cap.
import { formatDatePattern } from "@/lib/format/dates";
import { useCallback, useMemo } from "react";
import type { WorkerReportRow } from "../factoryworkerattendancereport/types";
import { CYCLE, workerCodeNum } from "../factoryworkerattendancereport/utils";
import {
  type AttendanceAdminCredentials,
  attendancePastDates,
  attendanceToday,
} from "../factoryattendance/attendanceEditPolicy";
import { useFactoryWorkerAttendanceReportData } from "./useFactoryWorkerAttendanceReportData";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryStaffCatalog, factoryStaffText } from "@/i18n/catalog/factory-staff";

export function useFactoryWorkerAttendanceReportModel() {
  const factoryWorkerAttendanceReportData = useFactoryWorkerAttendanceReportData();
  const {
    toast,
    canEditPastWithoutPassword,
    mode,
    setMode,
    customStart,
    setCustomStart,
    customEnd,
    setCustomEnd,
    filter,
    setFilter,
    hideFullAbsent,
    setHideFullAbsent,
    recordChanges,
    setEditMode,
    editMode,
    pending,
    setPending,
    approvalOpen,
    setApprovalOpen,
    approvalDates,
    setApprovalDates,
    approvalRecords,
    setApprovalRecords,
    saveTimer,
    dateRangeError,
    data,
    isLoading,
    isError,
    error,
    refetch,
    saveMutation,
  } = factoryWorkerAttendanceReportData;

  /* Batch-save pending edits after short debounce, requesting Admin approval for earlier dates. */
  const flushPending = useCallback(
    (newPending: Record<string, string | undefined>) => {
      if (saveTimer.current) clearTimeout(saveTimer.current);
      saveTimer.current = setTimeout(() => {
        const entries = Object.entries(newPending);
        if (entries.length === 0) return;
        const records = entries.map(([key, status]) => {
          const [workerId, attendanceDate] = key.split("|");
          return { workerId: Number(workerId), attendanceDate, status: status ?? "" };
        });
        const priorDates = attendancePastDates(records.map((record) => record.attendanceDate));
        if (priorDates.length > 0 && !canEditPastWithoutPassword(priorDates)) {
          setApprovalDates(priorDates);
          setApprovalRecords(records);
          setApprovalOpen(true);
        } else {
          saveMutation.mutate({ records });
        }
      }, 800);
    },
    [saveMutation, canEditPastWithoutPassword, setApprovalOpen, setApprovalDates, setApprovalRecords, saveTimer]
  );

  const cycleCell = useCallback(
    (workerId: number, date: string, currentStatus?: string) => {
      if (date > attendanceToday()) {
        toast({ title: factoryStaffText("factory-staff.futureDatesCannotBe"), variant: "destructive" });
        return;
      }
      const key = `${workerId}|${date}`;
      const next = CYCLE[currentStatus ?? ""] ?? "Present";
      const newPending = { ...pending, [key]: next };
      setPending(newPending);
      flushPending(newPending);
    },
    [pending, flushPending, toast, setPending]
  );

  const approveAttendanceSave = (credentials: AttendanceAdminCredentials) => {
    if (approvalRecords) saveMutation.mutate({ records: approvalRecords, credentials });
  };

  const handleApprovalOpenChange = (open: boolean) => {
    if (!open && approvalRecords) {
      // Cancelling the approval must also cancel uncommitted optimistic changes.
      setPending((current) => {
        const next = { ...current };
        for (const record of approvalRecords) {
          const key = `${record.workerId}|${record.attendanceDate}`;
          if (next[key] === record.status) delete next[key];
        }
        return next;
      });
      setApprovalRecords(null);
      setApprovalDates([]);
    }
    setApprovalOpen(open);
  };

  /* Get effective status for a cell (optimistic override or server data) */
  const effectiveStatus = useCallback(
    (worker: WorkerReportRow, date: string): string | undefined => {
      const key = `${worker.id}|${date}`;
      return key in pending ? pending[key] : worker.attendance[date];
    },
    [pending]
  );
  return {
    approvalDates,
    approvalOpen,
    approveAttendanceSave,
    customEnd,
    customStart,
    cycleCell,
    data,
    dateRangeError,
    editMode,
    effectiveStatus,
    error,
    filter,
    flushPending,
    handleApprovalOpenChange,
    hideFullAbsent,
    isError,
    isLoading,
    mode,
    pending,
    recordChanges,
    refetch,
    saveMutation,
    setCustomEnd,
    setCustomStart,
    setEditMode,
    setFilter,
    setHideFullAbsent,
    setMode,
    setPending,
  };
}

export function useFactoryWorkerAttendanceReportStats({
  customEnd,
  customStart,
  data,
  filter,
  hideFullAbsent,
  mode,
}: Pick<
  Awaited<ReturnType<typeof useFactoryWorkerAttendanceReportModel>>,
  "customEnd" | "customStart" | "data" | "filter" | "hideFullAbsent" | "mode"
>) {
  const { t } = useModuleTranslation(factoryStaffCatalog);
  /* Workers — sorted numerically by code */
  const sortedWorkers = useMemo(() => {
    if (!data) return [];
    return [...data.workers].sort((a, b) => workerCodeNum(a.employeeCode) - workerCodeNum(b.employeeCode));
  }, [data]);

  /* Filtered worker list */
  const filteredWorkers = useMemo(() => {
    let ws = sortedWorkers;
    if (hideFullAbsent) ws = ws.filter((w) => w.presentCount > 0 || w.recordedCount === 0);
    if (filter === "absent") ws = ws.filter((w) => w.absentCount > 0);
    if (filter === "present") ws = ws.filter((w) => w.absentCount === 0);
    return ws;
  }, [sortedWorkers, filter, hideFullAbsent]);

  /* Backend reconciles payroll, cash paid and advance settlements by period.
     Sum in cents so KPI/print totals agree exactly with stored payroll values. */
  const salaryKpi = useMemo(() => {
    if (!data || !data.dates.length) return null;
    let expectedCents = 0;
    let paidCents = 0;
    for (const w of filteredWorkers) {
      expectedCents += Math.round(Number(w.expectedSalary || "0") * 100);
      paidCents += Math.round(Number(w.paidSalary || "0") * 100);
    }
    return {
      totalExpected: expectedCents / 100,
      totalPaid: paidCents / 100,
      totalRemaining: (expectedCents - paidCents) / 100,
    };
  }, [filteredWorkers, data]);

  /* Counts for filter badges */
  const absentCount = sortedWorkers.filter((w) => w.absentCount > 0).length;
  const presentCount = sortedWorkers.filter((w) => w.absentCount === 0).length;
  const fullyAbsentCount = sortedWorkers.filter((w) => w.presentCount === 0 && w.recordedCount > 0).length;

  const overallPct =
    data && data.totals.presentDays + data.totals.absentDays > 0
      ? Math.round((data.totals.presentDays / (data.totals.presentDays + data.totals.absentDays)) * 100)
      : null;

  /* Range label for display */
  const rangeLabel = useMemo(() => {
    if (!data) {
      if (mode === "today") return t("factory-staff.today");
      if (mode === "yesterday") return t("factory-staff.yesterday");
      if (mode === "thisMonth") {
        const n = new Date();
        return formatDatePattern(n, "MMMM yyyy");
      }
      return `${customStart} → ${customEnd}`;
    }
    if (data.startDate === data.endDate) return data.startDate;
    if (data.dates.length > 0) {
      const s = data.dates[0];
      const e = data.dates[data.dates.length - 1];
      if (s.date.substring(0, 7) === e.date.substring(0, 7)) {
        return formatDatePattern(s.date, "MMMM yyyy");
      }
      return `${s.date} – ${e.date}`;
    }
    return `${data.startDate} – ${data.endDate}`;
  }, [data, mode, customStart, customEnd, t]);
  return {
    absentCount,
    filteredWorkers,
    fullyAbsentCount,
    overallPct,
    presentCount,
    rangeLabel,
    salaryKpi,
    sortedWorkers,
  };
}
