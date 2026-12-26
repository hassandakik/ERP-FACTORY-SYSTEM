// Extracted from ./useFactoryWorkerAttendanceReportModel.ts
import { useCallback, useMemo, useRef, useState } from "react";
import { useCompany } from "@/contexts/CompanyContext";
import { useExistingRecordChangeAccess } from "@/hooks/useExistingRecordChangeAccess";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { apiRequest } from "@/lib/queryClient";
import {
  AttendanceReportRequestError,
  readAttendanceReportResponse,
} from "../factoryworkerattendancereport/reportResponse";
import { validateAttendanceReportDateRange } from "@shared/attendanceReportDateRange";
import type { AttendanceFilter, AttendanceReportData, DateMode } from "../factoryworkerattendancereport/types";
import { isoMonthEnd, isoMonthStart, isoToday, isoYesterday } from "../factoryworkerattendancereport/utils";
import { type AttendanceAdminCredentials, canSkipAttendanceApproval } from "../factoryattendance/attendanceEditPolicy";
import { useToast } from "@/hooks/use-toast";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryStaffCatalog } from "@/i18n/catalog/factory-staff";

type AttendanceReportRecord = { workerId: number; attendanceDate: string; status: string };

type AttendanceReportSavePayload = {
  records: AttendanceReportRecord[];
  credentials?: AttendanceAdminCredentials;
};

export function useFactoryWorkerAttendanceReportData() {
  const { t } = useModuleTranslation(factoryStaffCatalog);
  const qc = useQueryClient();
  const { toast } = useToast();
  const { selectedCompany } = useCompany();
  const companyRole = selectedCompany?.role;
  const canEditPastWithoutPassword = useCallback(
    (dates: string[]) => canSkipAttendanceApproval(companyRole, dates),
    [companyRole]
  );
  /* Date mode state */
  const [mode, setMode] = useState<DateMode>("today");
  /* customStart/customEnd are used for both "thisMonth" navigation and "custom" range */
  const [customStart, setCustomStart] = useState(isoMonthStart);
  const [customEnd, setCustomEnd] = useState(isoMonthEnd);

  /* UI state */
  const [filter, setFilter] = useState<AttendanceFilter>("all");
  const [hideFullAbsent, setHideFullAbsent] = useState(false);
  const recordChanges = useExistingRecordChangeAccess(); // read-only roles never enter edit mode
  const [editModeRequested, setEditMode] = useState(false);
  const editMode = recordChanges.allowed && editModeRequested;

  /* Pending optimistic edits: "workerId|date" → status */
  const [pending, setPending] = useState<Record<string, string | undefined>>({});
  const [approvalOpen, setApprovalOpen] = useState(false);
  const [approvalDates, setApprovalDates] = useState<string[]>([]);
  const [approvalRecords, setApprovalRecords] = useState<AttendanceReportRecord[] | null>(null);
  const saveTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  /* Computed start/end from mode */
  const { startDate, endDate } = useMemo(() => {
    if (mode === "today") return { startDate: isoToday(), endDate: isoToday() };
    if (mode === "yesterday") return { startDate: isoYesterday(), endDate: isoYesterday() };
    if (mode === "thisMonth") return { startDate: customStart, endDate: customEnd };
    return { startDate: customStart, endDate: customEnd };
  }, [mode, customStart, customEnd]);

  const dateRangeError = useMemo(() => validateAttendanceReportDateRange(startDate, endDate), [startDate, endDate]);
  const queryKey = ["/api/factory/workers/attendance-report", startDate, endDate];

  const { data, isLoading, isError, error, refetch } = useQuery<AttendanceReportData>({
    queryKey,
    queryFn: createQueryFn({ startDate, endDate }),
    enabled: dateRangeError === null,
    // A proxy 502/503 can be transient. Do not retry denied, missing or malformed responses.
    retry: (failureCount, requestError) =>
      failureCount < 2 && (!(requestError instanceof AttendanceReportRequestError) || requestError.retryable),
    retryDelay: (failureCount) => Math.min(1000 * 2 ** failureCount, 3000),
  });

  /* Save changes using the same historical-date approval rule as the daily Attendance page. */
  const saveMutation = useMutation({
    // Save sequentially: a delayed response must never overwrite a newer status.
    scope: { id: "factory-worker-attendance-report" },
    mutationFn: async ({ records, credentials }: AttendanceReportSavePayload) => {
      if (!recordChanges.allowed) throw new Error(recordChanges.reason ?? "");
      const validRecords = records.filter((r) => r.status !== "");
      const blankRecords = records.filter((r) => r.status === "");
      const promises: Promise<unknown>[] = [];
      if (validRecords.length > 0) {
        promises.push(
          apiRequest("POST", "/api/factory/attendance/bulk", {
            records: validRecords,
            ...credentials,
          })
        );
      }
      // Do not silently ignore a failed clear request (including a 404).
      for (const record of blankRecords) {
        promises.push(
          apiRequest("POST", "/api/factory/attendance/clear", {
            workerId: record.workerId,
            attendanceDate: record.attendanceDate,
            ...credentials,
          })
        );
      }
      await Promise.all(promises);
    },
    onSuccess: async (_result, { records, credentials }: AttendanceReportSavePayload) => {
      // Keep optimistic edits displayed until the refreshed server report arrives.
      await Promise.all([
        qc.invalidateQueries({ queryKey: ["/api/factory/workers/attendance-report"] }),
        qc.invalidateQueries({ queryKey: ["/api/factory/attendance"] }),
      ]);
      // A newer edit to the same cell must not be discarded by an older response.
      setPending((current) => {
        const next = { ...current };
        for (const record of records) {
          const key = `${record.workerId}|${record.attendanceDate}`;
          if (next[key] === record.status) delete next[key];
        }
        return next;
      });
      if (credentials) {
        setApprovalOpen(false);
        setApprovalRecords(null);
        setApprovalDates([]);
      }
    },
    onError: (error: Error, { records, credentials }: AttendanceReportSavePayload) => {
      // A declined historical edit remains visible while the Admin retries.
      // For other failures, revert the rejected optimistic cells explicitly.
      if (!credentials) {
        setPending((current) => {
          const next = { ...current };
          for (const record of records) {
            const key = `${record.workerId}|${record.attendanceDate}`;
            if (next[key] === record.status) delete next[key];
          }
          return next;
        });
      }
      toast({
        title: t("factory-staff.attendanceWasNotSaved"),
        description: error.message || t("factory-staff.theAttendanceChangeWas"),
        variant: "destructive",
      });
      void qc.invalidateQueries({ queryKey: ["/api/factory/workers/attendance-report"] });
    },
  });
  return {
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
  };
}

function createQueryFn({ startDate, endDate }: { startDate: string; endDate: string }) {
  return async () => {
    const res = await fetch(`/api/factory/workers/attendance-report?startDate=${startDate}&endDate=${endDate}`, {
      credentials: "include",
      cache: "no-store",
      headers: { Accept: "application/json" },
    });
    return readAttendanceReportResponse(res);
  };
}
