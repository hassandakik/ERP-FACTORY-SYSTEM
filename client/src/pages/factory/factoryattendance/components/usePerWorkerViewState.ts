import { useAttendanceApproval } from "../useAttendanceApproval";
import { useAttendanceDateRange } from "../useAttendanceDateRange";
// Extracted from ./PerWorkerView.tsx
import { useCompany } from "@/contexts/CompanyContext";
import { useExistingRecordChangeAccess } from "@/hooks/useExistingRecordChangeAccess";
import { useState, useEffect } from "react";
import { useQuery, useMutation } from "@tanstack/react-query";
import { queryClient, apiRequest } from "@/lib/queryClient";
import { useToast } from "@/hooks/use-toast";
import type { AttendanceBulkRecord, AttendanceRecord, WorkerRow } from "../types";
import {
  attendancePastDates,
  attendanceSaveDates,
  canSkipAttendanceApproval,
  type AttendanceAdminCredentials,
} from "../attendanceEditPolicy";
import { generateDateRange } from "../utils";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryStaffCatalog } from "@/i18n/catalog/factory-staff";
import { saveErrorToast } from "@/lib/saveErrorToast";

export function usePerWorkerViewState() {
  const { t } = useModuleTranslation(factoryStaffCatalog);
  const { toast } = useToast();
  const { selectedCompany } = useCompany();
  const recordChanges = useExistingRecordChangeAccess();
  const [selectedWorkerId, setSelectedWorkerId] = useState<string>("");
  const [workerComboOpen, setWorkerComboOpen] = useState(false);
  const range = useAttendanceDateRange();
  const { startDate, endDate } = range;
  const [initialDates, setInitialDates] = useState<Record<string, boolean>>({});
  const [checkedDates, setCheckedDates] = useState<Record<string, boolean>>({});
  const { approvalDialog, pendingApprovalRecords, requestApproval, closeApproval } =
    useAttendanceApproval<AttendanceBulkRecord>();

  const { data: workersList, isLoading: loadingWorkers } = useQuery<WorkerRow[]>({
    queryKey: ["/api/factory/workers?active=true"],
  });

  const workerIdNum = selectedWorkerId ? parseInt(selectedWorkerId) : null;

  const {
    data: attendanceRecords,
    isLoading: loadingAttendance,
    isError: attendanceError,
    refetch: refetchAttendance,
  } = useQuery<AttendanceRecord[]>({
    queryKey: ["/api/factory/attendance/worker", workerIdNum, startDate, endDate],
    queryFn: async () => {
      if (!workerIdNum) return [];
      const res = await fetch(
        `/api/factory/attendance/worker/${workerIdNum}?startDate=${startDate}&endDate=${endDate}`,
        { credentials: "include" }
      );
      if (!res.ok) throw new Error(t("factory-staff.failedToLoadAttendance"));
      return res.json();
    },
    enabled: !!workerIdNum && !!startDate && !!endDate,
  });

  // Pre-fill checkboxes from DB whenever records or date range changes.
  useEffect(() => {
    const dates = generateDateRange(startDate, endDate);
    const next: Record<string, boolean> = {};
    for (const d of dates) {
      // Sunday (getDay() === 0) defaults to Present; all other days default to Absent
      const isSunday = new Date(d + "T00:00:00").getDay() === 0;
      next[d] = isSunday;
    }
    if (attendanceRecords) {
      for (const r of attendanceRecords) {
        // Any status other than Absent counts as "present" (checked):
        // Present, Late, Half Day, Leave all = checked
        next[r.attendanceDate] = r.status !== "Absent";
      }
    }
    setInitialDates(next);
    setCheckedDates(next);
  }, [attendanceRecords, startDate, endDate]);

  const dates = generateDateRange(startDate, endDate);
  const saveDates = attendanceSaveDates(selectedCompany?.role, dates, initialDates, checkedDates);
  const priorDates = attendancePastDates(saveDates);
  const approvalRequired = priorDates.length > 0 && !canSkipAttendanceApproval(selectedCompany?.role, priorDates);
  const presentCount = Object.values(checkedDates).filter(Boolean).length;
  const absentCount = dates.length - presentCount;

  const toggleDate = (date: string) => {
    setCheckedDates((prev) => ({ ...prev, [date]: !prev[date] }));
  };

  const markAll = (present: boolean) => setCheckedDates(Object.fromEntries(dates.map((d) => [d, present])));
  const selectAll = () => markAll(true);
  const deselectAll = () => markAll(false);

  const saveMutation = useMutation({
    mutationFn: (payload: { records: AttendanceBulkRecord[]; credentials?: AttendanceAdminCredentials }) => {
      if (!recordChanges.allowed) throw new Error(recordChanges.reason ?? "");
      return apiRequest("POST", "/api/factory/attendance/bulk", { records: payload.records, ...payload.credentials });
    },
    onSuccess: (_, { records }) => {
      closeApproval();
      void queryClient.invalidateQueries({
        queryKey: ["/api/factory/attendance/worker", workerIdNum, startDate, endDate],
      });
      toast({
        title: t("factory-staff.attendanceSaved"),
        description: t("factory-staff.daysSavedForThis", { count: String(records.length) }),
      });
    },
    onError: saveErrorToast(toast, { title: t("factory-staff.saveFailed") }),
  });

  const handleSave = () => {
    if (!workerIdNum) return;
    // Build a map of existing DB statuses so we can preserve granular statuses
    // (Late, Half Day, Leave) for dates that are checked but not newly toggled.
    const existingStatusMap: Record<string, string> = {};
    if (attendanceRecords) {
      for (const r of attendanceRecords) {
        existingStatusMap[r.attendanceDate] = r.status;
      }
    }
    const records: AttendanceBulkRecord[] = saveDates.map((d): AttendanceBulkRecord => {
      if (checkedDates[d]) {
        // Preserve existing granular status (Late, Half Day, Leave) if the date
        // is checked; fall back to "Present" for new/previously-absent dates.
        const existing = existingStatusMap[d];
        const status: AttendanceBulkRecord["status"] =
          existing === "Late" || existing === "Half Day" || existing === "Leave" ? existing : "Present";
        return { workerId: workerIdNum, attendanceDate: d, status };
      }
      return { workerId: workerIdNum, attendanceDate: d, status: "Absent" };
    });
    if (approvalRequired) {
      requestApproval(priorDates, records);
    } else {
      saveMutation.mutate({ records });
    }
  };

  const approveAttendanceSave = (credentials: AttendanceAdminCredentials) => {
    if (pendingApprovalRecords) saveMutation.mutate({ records: pendingApprovalRecords, credentials });
  };

  const selectedWorker = (workersList ?? []).find((w) => w.id === workerIdNum);
  return {
    ...approvalDialog,
    ...range,
    approvalRequired,
    recordChanges,
    setSelectedWorkerId,
    selectedWorkerId,
    workerComboOpen,
    setWorkerComboOpen,
    checkedDates,
    loadingWorkers,
    workersList,
    workerIdNum,
    loadingAttendance,
    attendanceError,
    attendanceRecords,
    // Saving before the marked days are known would overwrite them as absent.
    attendanceLoaded: Boolean(attendanceRecords),
    refetchAttendance,
    dates,
    presentCount,
    absentCount,
    toggleDate,
    selectAll,
    deselectAll,
    saveMutation,
    handleSave,
    approveAttendanceSave,
    selectedWorker,
  };
}
