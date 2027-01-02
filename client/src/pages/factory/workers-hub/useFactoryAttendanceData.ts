import { usesScanAttendance } from "@shared/beirutAttendance";
import { attendanceDefaults } from "../factoryattendance/dailyAttendanceChanges";
import { dailyAttendanceChanges } from "../factoryattendance/dailyAttendanceChanges";
import { useAttendanceApproval } from "../factoryattendance/useAttendanceApproval";
import { useSaveAction } from "@/hooks/use-save-action";
import { getErrorDetails } from "@shared/errorUtils";
import { useCallback, useEffect, useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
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
import { useAttendanceDay } from "../factoryattendance/useAttendanceDay";
import type { AttendanceWhatsappSettings } from "./factoryAttendanceTypes";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryStaffCatalog } from "@/i18n/catalog/factory-staff";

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

  const [selectedDate, setSelectedDate] = useAttendanceDay();
  const { approvalDialog, pendingApprovalRecords, requestApproval, closeApproval } =
    useAttendanceApproval<AttendanceBulkRecord>();
  // Shift is no longer user-selectable on this screen. Keep an empty value for existing exports.
  const shift = "";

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

  const scanAttendance = usesScanAttendance(selectedCompany?.id, selectedDate);
  useEffect(() => {
    if (!data) return;
    const initial = attendanceDefaults(data.workers, scanAttendance);
    const notes: Record<number, string> = {};
    for (const row of data.attendance ?? []) {
      initial[row.workerId] = row.status as AttendanceStatus;
      notes[row.workerId] = row.notes || "";
    }
    setAttendanceMap(initial);
    setNotesMap(notes);
  }, [data, scanAttendance]);

  const attendanceWaGroupId = attendanceWhatsappSettings?.attendanceWhatsappGroupId ?? "";

  const sendWhatsappImageMutation = useSaveAction({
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
    success: t("factory-staff.attendanceImageSentTo"),
    errorTitle: t("factory-staff.failedToSendWhatsapp"),
  });

  const saveMutation = useSaveAction({
    mutationFn: (payload: { records: AttendanceBulkRecord[]; credentials?: AttendanceAdminCredentials }) =>
      apiRequest("POST", "/api/factory/attendance/bulk", {
        records: payload.records,
        ...payload.credentials,
      }),
    invalidate: [companyQueryKey("/api/factory/attendance", selectedCompany?.id, selectedDate)],
    success: {
      title: t("factory-staff.attendanceSaved"),
      description: t("factory-staff.savedFor", { selectedDate: String(selectedDate) }),
    },
    onSaved: closeApproval,
    errorTitle: t("factory-staff.saveFailed"),
  });

  const handleSave = () => {
    if (!data?.workers.length) return;
    const records = dailyAttendanceChanges(data, selectedDate, attendanceMap, notesMap);
    if (!records.length) {
      void reloadAttendance();
      return;
    }
    const priorDates = attendancePastDates(records.map((record) => record.attendanceDate));
    if (priorDates.length && !canEditPastWithoutPassword(priorDates)) {
      requestApproval(priorDates, records);
    } else {
      saveMutation.mutate({ records });
    }
  };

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
    setAttendanceMap(attendanceDefaults(data.workers, scanAttendance));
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
