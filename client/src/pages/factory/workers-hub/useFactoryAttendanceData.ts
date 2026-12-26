import { useAttendanceApproval } from "../factoryattendance/useAttendanceApproval";
// Extracted from ./FactoryAttendance.tsx to keep that module under the source-size cap.
import { useSaveAction } from "@/hooks/use-save-action";
import { getErrorDetails } from "@shared/errorUtils";
import { useCallback, useEffect, useRef, useState } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { apiRequest } from "@/lib/queryClient";
import { factoryApiRequest } from "@/lib/factoryApi";
import { useCompany } from "@/contexts/CompanyContext";
import { companyQueryKey } from "@/lib/companyQueryScope";
import { useToast } from "@/hooks/use-toast";
import { POPUP_BLOCKED_TOAST } from "@/lib/popupBlockedToast";
import { printDocument } from "@/lib/printDocument";
import { useExistingRecordChangeAccess } from "@/hooks/useExistingRecordChangeAccess";
import type {
  AttendanceBulkRecord,
  AttendanceRecord,
  AttendanceStatus,
  ViewMode,
  WorkerRow,
} from "../factoryattendance/types";
import {
  exportRangeExcel,
  generateDateRange,
  generateRangePrintHtml,
  getInitialMode,
  setModeInUrl,
} from "../factoryattendance/utils";
import {
  type AttendanceAdminCredentials,
  attendancePastDates,
  attendanceToday,
  canSkipAttendanceApproval,
} from "../factoryattendance/attendanceEditPolicy";
import type { AttendanceWhatsappSettings } from "./factoryAttendanceTypes";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryStaffCatalog } from "@/i18n/catalog/factory-staff";
import { saveErrorToast } from "@/lib/saveErrorToast";

// ── Per Worker View ────────────────────────────────────────────────────────────

export function useFactoryAttendanceData() {
  const { t } = useModuleTranslation(factoryStaffCatalog);
  const { toast } = useToast();
  const { selectedCompany } = useCompany();
  // View Only / Create Only roles read attendance but never save or bulk-mark it.
  const recordChanges = useExistingRecordChangeAccess();
  const companyRole = selectedCompany?.role;
  const canEditPastWithoutPassword = useCallback(
    (dates: string[]) => canSkipAttendanceApproval(companyRole, dates),
    [companyRole]
  );
  const [mode, setMode] = useState<ViewMode>(getInitialMode);

  const showDailyAttendance = () => {
    setMode("daily");
    setModeInUrl("daily");
  };

  // ── Daily attendance state ────────────────────────────────────
  const [selectedDate, setSelectedDate] = useState<string>(attendanceToday);
  const { approvalDialog, pendingApprovalRecords, requestApproval, closeApproval } =
    useAttendanceApproval<AttendanceBulkRecord>();
  // Shift is no longer user-selectable on this screen. Keep an empty value for existing save/export payloads.
  const shift = "";

  // ── Range export state ────────────────────────────────────────
  const [rangeStart, setRangeStart] = useState<string>(attendanceToday);
  const [rangeEnd, setRangeEnd] = useState<string>(attendanceToday);
  const [isExportingRange, setIsExportingRange] = useState(false);
  const [rangePrintDialog, setRangePrintDialog] = useState<"excel" | "print" | null>(null);
  const [attendanceMap, setAttendanceMap] = useState<Record<number, AttendanceStatus>>({});
  const [notesMap, setNotesMap] = useState<Record<number, string>>({});
  const [workerSearch, setWorkerSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState<"all" | "present" | "absent" | "other">("all");
  const attendanceReportRef = useRef<HTMLDivElement>(null);

  const {
    data,
    isLoading,
    isError: attendanceFailed,
    refetch: reloadAttendance,
  } = useQuery<{ workers: WorkerRow[]; attendance: AttendanceRecord[] }>({
    queryKey: companyQueryKey("/api/factory/attendance", selectedCompany?.id, selectedDate),
    enabled: Boolean(selectedCompany?.id),
    queryFn: async () => {
      const res = await fetch(`/api/factory/attendance?date=${selectedDate}`, { credentials: "include" });
      if (!res.ok) throw new Error((await res.json()).message || t("factory-staff.failedToFetchAttendance"));
      return res.json();
    },
  });

  const { data: attendanceWhatsappSettings } = useAttendanceWhatsappSettings(selectedCompany?.id);

  useEffect(() => {
    if (!data) return;
    const newMap: Record<number, AttendanceStatus> = {};
    const newNotes: Record<number, string> = {};
    for (const w of data.workers) {
      newMap[w.id] = w.active === false ? "Absent" : "Present";
    }
    for (const a of data.attendance) {
      newMap[a.workerId] = a.status as AttendanceStatus;
      newNotes[a.workerId] = a.notes || "";
    }
    setAttendanceMap(newMap);
    setNotesMap(newNotes);
  }, [data]);

  const attendanceWaGroupId = attendanceWhatsappSettings?.attendanceWhatsappGroupId ?? "";

  const sendWhatsappImageMutation = useMutation({
    mutationFn: async () => {
      if (!attendanceReportRef.current) throw new Error(t("factory-staff.attendanceImageIsNot"));

      const html2canvas = (await import("html2canvas")).default;
      const canvas = await html2canvas(attendanceReportRef.current, {
        backgroundColor: "#111315",
        scale: 2,
        logging: false,
      });

      const title = t("factory-staff.attendanceReport2", { selectedDate: String(selectedDate) });
      const res = await factoryApiRequest("POST", "/api/factory/send-mix-batch-image-whatsapp", {
        imageBase64: canvas.toDataURL("image/png"),
        date: selectedDate,
        fileName: `Attendance_${selectedDate}.png`,
        caption: title,
        reportLabel: title,
        destination: "attendance",
      });
      return res.json();
    },
    onSuccess: () => {
      toast({ title: t("factory-staff.attendanceImageSentTo") });
    },
    onError: saveErrorToast(toast, { title: t("factory-staff.failedToSendWhatsapp") }),
  });

  const saveMutation = useSaveAction({
    mutationFn: (payload: { records: AttendanceBulkRecord[]; credentials?: AttendanceAdminCredentials }) =>
      apiRequest("POST", "/api/factory/attendance/bulk", {
        records: payload.records,
        ...payload.credentials,
      }),
    invalidate: [
      {
        queryKey: companyQueryKey("/api/factory/attendance", selectedCompany?.id, selectedDate),
      },
    ],
    success: {
      title: t("factory-staff.attendanceSaved"),
      description: t("factory-staff.savedFor", { selectedDate: String(selectedDate) }),
    },
    onSaved: closeApproval,
    errorTitle: t("factory-staff.saveFailed"),
  });

  const handleSave = useCallback(() => {
    if (!data?.workers.length) return;
    const records = data.workers
      .filter((w) => w.active !== false)
      .map((w) => ({
        workerId: w.id,
        attendanceDate: selectedDate,
        shift: shift || undefined,
        status: attendanceMap[w.id] ?? "Present",
        notes: notesMap[w.id] || undefined,
      }));
    const priorDates = attendancePastDates(records.map((record) => record.attendanceDate));
    if (priorDates.length && !canEditPastWithoutPassword(priorDates)) {
      requestApproval(priorDates, records);
    } else {
      saveMutation.mutate({ records });
    }
  }, [data, selectedDate, shift, attendanceMap, notesMap, saveMutation, canEditPastWithoutPassword, requestApproval]);

  const approveAttendanceSave = (credentials: AttendanceAdminCredentials) => {
    if (pendingApprovalRecords) saveMutation.mutate({ records: pendingApprovalRecords, credentials });
  };

  const markAll = (status: AttendanceStatus) => {
    if (!data?.workers) return;
    const next: Record<number, AttendanceStatus> = {};
    for (const w of data.workers.filter((w) => w.active !== false)) next[w.id] = status;
    setAttendanceMap(next);
  };

  const reset = () => {
    if (!data?.workers) return;
    const next: Record<number, AttendanceStatus> = {};
    for (const w of data.workers.filter((w) => w.active !== false)) next[w.id] = "Present";
    setAttendanceMap(next);
    setNotesMap({});
  };

  const setStatus = (workerId: number, status: AttendanceStatus) => {
    setAttendanceMap((prev) => ({ ...prev, [workerId]: status }));
  };

  const setNotes = (workerId: number, notes: string) => {
    setNotesMap((prev) => ({ ...prev, [workerId]: notes }));
  };

  const handleRangeExport = async (lang: "en" | "ar", mode: "excel" | "print") => {
    if (!rangeStart || !rangeEnd) return;
    if (rangeStart > rangeEnd) {
      toast({
        title: t("factory-staff.invalidDateRange"),
        description: t("factory-staff.theFromDateMust"),
        variant: "destructive",
      });
      return;
    }
    setIsExportingRange(true);
    setRangePrintDialog(null);
    try {
      const res = await fetch(`/api/factory/attendance/range?startDate=${rangeStart}&endDate=${rangeEnd}`, {
        credentials: "include",
      });
      if (!res.ok) throw new Error(t("factory-staff.failedToFetchRange"));
      const { workers: rangeWorkers, attendance: rangeAttendance } = await res.json();
      const dates = generateDateRange(rangeStart, rangeEnd);
      if (mode === "excel") {
        void exportRangeExcel(rangeWorkers, rangeAttendance, dates, rangeStart, rangeEnd, lang);
      } else {
        // Print should only show active workers — inactive ones have no records
        // and would incorrectly default to "Present" for every day.
        const activeOnly = (rangeWorkers as WorkerRow[]).filter((w) => w.active !== false);
        const html = generateRangePrintHtml(activeOnly, rangeAttendance, dates, rangeStart, rangeEnd, lang);
        openPrintWindow(html);
      }
    } catch (err) {
      toast({
        title: mode === "print" ? t("factory-staff.printFailed") : t("factory-staff.exportFailed"),
        description: getErrorDetails(err).message,
        variant: "destructive",
      });
    } finally {
      setIsExportingRange(false);
    }
  };

  const [printDialog, setPrintDialog] = useState<"blank" | "results" | "excel-blank" | "excel-results" | null>(null);

  const openPrintWindow = (html: string) => {
    printDocument(html, { onBlocked: () => toast(POPUP_BLOCKED_TOAST) });
  };
  return {
    ...approvalDialog,
    attendanceFailed: attendanceFailed && !data,
    reloadAttendance,
    approveAttendanceSave,
    attendanceMap,
    attendanceReportRef,
    attendanceWaGroupId,
    canEditPastWithoutPassword,
    data,
    handleRangeExport,
    handleSave,
    isExportingRange,
    isLoading,
    markAll,
    mode,
    notesMap,
    openPrintWindow,
    printDialog,
    rangeEnd,
    rangePrintDialog,
    rangeStart,
    recordChanges,
    reset,
    saveMutation,
    selectedDate,
    sendWhatsappImageMutation,
    setNotes,
    setPrintDialog,
    setRangeEnd,
    setRangePrintDialog,
    setRangeStart,
    setSelectedDate,
    setStatus,
    setStatusFilter,
    setWorkerSearch,
    shift,
    showDailyAttendance,
    statusFilter,
    workerSearch,
  };
}

function useAttendanceWhatsappSettings(companyId: number | undefined) {
  return useQuery<AttendanceWhatsappSettings>({
    queryKey: companyQueryKey("/api/factory/settings?scope=attendance", companyId),
    enabled: Boolean(companyId),
    queryFn: async () => {
      const res = await factoryApiRequest("GET", "/api/factory/settings?scope=attendance");
      return res.json();
    },
    staleTime: 30_000,
  });
}
