import { usesScanAttendance } from "@shared/beirutAttendance";
import { attendanceDefaults } from "../factoryattendance/dailyAttendanceChanges";
import { changedEmployeeRows } from "../factoryattendance/dailyAttendanceChanges";
// Extracted from ./FactoryEmployeeAttendanceTab.tsx to keep that module under the source-size cap.
import { useSaveAction } from "@/hooks/use-save-action";
import { useExistingRecordChangeAccess } from "@/hooks/useExistingRecordChangeAccess";
import { useEffect, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { apiRequest } from "@/lib/queryClient";
import { useCompany } from "@/contexts/CompanyContext";
import { companyQueryKey } from "@/lib/companyQueryScope";
import type { AttendancePrintKind } from "../factoryattendance/components/AttendanceActionsMenu";
import {
  type AttendanceAdminCredentials,
  attendancePastDates,
  attendanceToday,
  canSkipAttendanceApproval,
} from "../factoryattendance/attendanceEditPolicy";
import { statusPillClass } from "@/lib/statusColors";
import { StatCard, statToneFromClass, statValueToneFor } from "@/components/StatCard";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryPayrollCatalog } from "@/i18n/catalog/factory-payroll";

export type AttendanceStatus = "Present" | "Absent" | "Late" | "Half Day" | "Leave";

type ViewMode = "daily" | "perEmployee";

export interface EmployeeAttendanceBulkRecord {
  employeeId: number;
  attendanceDate: string;
  status: string;
  notes?: string;
}

export interface EmpRow {
  id: number;
  firstName: string;
  lastName: string;
  code: string | null;
  department: string | null;
}

export interface AttRecord {
  id: number;
  employeeId: number;
  attendanceDate: string;
  status: string;
  notes: string | null;
}

export const STATUS_OPTIONS: AttendanceStatus[] = ["Present", "Absent", "Late", "Half Day", "Leave"];

// Visual-only palette: status identifiers and attendance rules remain unchanged.
export const STATUS_COLORS: Record<string, string> = {
  Present: statusPillClass("success"),
  Absent: statusPillClass("danger"),
  Late: statusPillClass("warning"),
  "Half Day": statusPillClass("info"),
  Leave: statusPillClass("accent"),
};

function localDateStr(d: Date) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

export function generateDateRange(start: string, end: string): string[] {
  const dates: string[] = [];
  const cur = new Date(start + "T00:00:00");
  const endDate = new Date(end + "T00:00:00");
  while (cur <= endDate) {
    dates.push(localDateStr(cur));
    cur.setDate(cur.getDate() + 1);
  }
  return dates;
}

export function SummaryCard({
  icon,
  label,
  value,
  color,
  testId,
}: {
  icon: React.JSX.Element;
  label: string;
  value: number;
  color: string;
  testId: string;
}) {
  const tone = statToneFromClass(color);
  return (
    <StatCard
      title={label}
      value={<span data-testid={testId}>{value}</span>}
      icon={icon}
      tone={tone}
      valueTone={statValueToneFor(tone)}
    />
  );
}

export function useFactoryEmployeeAttendanceTabState() {
  const { t } = useModuleTranslation(factoryPayrollCatalog);
  const { selectedCompany } = useCompany();
  const recordChanges = useExistingRecordChangeAccess();
  const [mode, setMode] = useState<ViewMode>("daily");

  const [selectedDate, setSelectedDate] = useState(attendanceToday);
  const canEditPastWithoutPassword = canSkipAttendanceApproval(selectedCompany?.role, [selectedDate]);
  const [approvalOpen, setApprovalOpen] = useState(false);
  const [approvalDates, setApprovalDates] = useState<string[]>([]);
  const [pendingApprovalRecords, setPendingApprovalRecords] = useState<EmployeeAttendanceBulkRecord[] | null>(null);
  const [printDialog, setPrintDialog] = useState<AttendancePrintKind | null>(null);
  const [attendanceMap, setAttendanceMap] = useState<Record<number, AttendanceStatus>>({});
  const [notesMap, setNotesMap] = useState<Record<number, string>>({});
  const { data, isLoading, isError, refetch } = useQuery<{ employees: EmpRow[]; attendance: AttRecord[] }>({
    queryKey: companyQueryKey("/api/factory/employee-attendance", selectedCompany?.id, selectedDate),
    enabled: Boolean(selectedCompany?.id),
    queryFn: async () => {
      const res = await fetch(`/api/factory/employee-attendance?date=${selectedDate}`, { credentials: "include" });
      if (!res.ok) throw new Error(t("factory-payroll.failedToFetch"));
      return res.json();
    },
  });

  useEffect(() => {
    setAttendanceMap({});
    setNotesMap({});
    setApprovalOpen(false);
    setPendingApprovalRecords(null);
  }, [selectedCompany?.id, selectedCompany?.role]);
  const scanAttendance = usesScanAttendance(selectedCompany?.id, selectedDate);
  useEffect(() => {
    if (!data) return;
    const initial = attendanceDefaults(data.employees, scanAttendance);
    const notes: Record<number, string> = {};
    for (const row of data.attendance ?? []) {
      initial[row.employeeId] = row.status as AttendanceStatus;
      notes[row.employeeId] = row.notes || "";
    }
    setAttendanceMap(initial);
    setNotesMap(notes);
  }, [data, scanAttendance]);

  const saveMutation = useSaveAction({
    mutationFn: createSaveRequest({ recordChanges }),
    invalidate: [
      {
        queryKey: companyQueryKey("/api/factory/employee-attendance", selectedCompany?.id, selectedDate),
      },
    ],
    success: {
      title: t("factory-payroll.attendanceSaved"),
      description: t("factory-payroll.savedFor", { selectedDate: String(selectedDate) }),
    },
    onSaved: () => {
      setApprovalOpen(false);
      setPendingApprovalRecords(null);
    },
    errorTitle: t("factory-payroll.saveFailed"),
  });

  const handleSave = () => {
    if (!selectedCompany?.id || !data?.employees?.length) return;
    const records = employeeEdits(data, selectedDate, attendanceMap, notesMap);
    if (!records.length) return void refetch();
    const priorDates = attendancePastDates(records.map((record) => record.attendanceDate));
    if (priorDates.length && !canEditPastWithoutPassword) {
      setApprovalDates(priorDates);
      setPendingApprovalRecords(records);
      setApprovalOpen(true);
    } else {
      saveMutation.mutate({ records });
    }
  };
  const approveAttendanceSave = (credentials: AttendanceAdminCredentials) => {
    if (selectedCompany?.id && pendingApprovalRecords)
      saveMutation.mutate({ records: pendingApprovalRecords, credentials });
  };

  const markAll = (status: AttendanceStatus) => {
    if (!data?.employees) return;
    const next: Record<number, AttendanceStatus> = {};
    for (const e of data.employees) next[e.id] = status;
    setAttendanceMap(next);
  };

  const reset = () => {
    if (!data?.employees) return;
    setAttendanceMap(attendanceDefaults(data.employees, scanAttendance));
    setNotesMap({});
  };

  const emps = data?.employees ?? [];
  const counts = {
    total: emps.length,
    present: emps.filter((e) => attendanceMap[e.id] === "Present").length,
    absent: emps.filter((e) => attendanceMap[e.id] === "Absent").length,
    other: emps.filter((e) => {
      const s = attendanceMap[e.id];
      return s !== "Present" && s !== "Absent";
    }).length,
  };
  return {
    data,
    refetch,
    isError,
    canEditPastWithoutPassword,
    approvalDates,
    approvalOpen,
    approveAttendanceSave,
    attendanceMap,
    counts,
    emps,
    handleSave,
    isLoading,
    markAll,
    mode,
    notesMap,
    recordChanges,
    reset,
    saveMutation,
    selectedCompany,
    selectedDate,
    setApprovalOpen,
    setAttendanceMap,
    setMode,
    setNotesMap,
    setSelectedDate,
    printDialog,
    setPrintDialog,
  };
}

function createSaveRequest({ recordChanges }: { recordChanges: ReturnType<typeof useExistingRecordChangeAccess> }) {
  return (payload: { records: EmployeeAttendanceBulkRecord[]; credentials?: AttendanceAdminCredentials }) => {
    if (!recordChanges.allowed) throw new Error(recordChanges.reason ?? "");
    return apiRequest("POST", "/api/factory/employee-attendance/bulk", {
      records: payload.records,
      ...payload.credentials,
    });
  };
}

function employeeEdits(
  data: { employees: EmpRow[]; attendance: AttRecord[] },
  selectedDate: string,
  attendanceMap: Record<number, AttendanceStatus>,
  notesMap: Record<number, string>
) {
  return changedEmployeeRows(
    data.employees
      .filter((e) => attendanceMap[e.id])
      .map((e) => ({
        employeeId: e.id,
        attendanceDate: selectedDate,
        status: attendanceMap[e.id],
        notes: notesMap[e.id] || undefined,
      })),
    data.attendance
  );
}
