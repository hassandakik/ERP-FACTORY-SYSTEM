// Extracted from ./FactoryEmployeeAttendanceTab.tsx to keep that module under the source-size cap.
import type { ClientErrorLike } from "@/lib/clientError";
import { useExistingRecordChangeAccess } from "@/hooks/useExistingRecordChangeAccess";
import { useEffect, useState } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { useCompany } from "@/contexts/CompanyContext";
import { companyQueryKey } from "@/lib/companyQueryScope";
import { useToast } from "@/hooks/use-toast";
import {
  type AttendanceAdminCredentials,
  attendancePastDates,
  attendanceSaveDates,
  attendanceToday,
  canSkipAttendanceApproval,
} from "../factoryattendance/attendanceEditPolicy";
import {
  generateDateRange,
  type AttRecord,
  type EmpRow,
  type EmployeeAttendanceBulkRecord,
} from "./useFactoryEmployeeAttendanceTabState";
import { API } from "@/lib/api/endpoints";

export function usePerEmployeeViewState() {
  const { toast } = useToast();
  const { selectedCompany } = useCompany();
  const recordChanges = useExistingRecordChangeAccess();
  const [selectedEmpId, setSelectedEmpId] = useState<string>("");
  const [empComboOpen, setEmpComboOpen] = useState(false);
  const [startDate, setStartDate] = useState(attendanceToday);
  const [endDate, setEndDate] = useState(attendanceToday);
  const [initialDates, setInitialDates] = useState<Record<string, boolean>>({});
  const [checkedDates, setCheckedDates] = useState<Record<string, boolean>>({});
  const [approvalOpen, setApprovalOpen] = useState(false);
  const [approvalDates, setApprovalDates] = useState<string[]>([]);
  const [pendingApprovalRecords, setPendingApprovalRecords] = useState<EmployeeAttendanceBulkRecord[] | null>(null);

  const { data: empList } = useQuery<EmpRow[]>({
    queryKey: companyQueryKey(API.factory.employees.path, selectedCompany?.id),
    enabled: Boolean(selectedCompany?.id),
    queryFn: async () => {
      const res = await fetch(API.factory.employees.path, { credentials: "include" });
      if (!res.ok) throw new Error("Failed");
      return res.json();
    },
  });

  const empIdNum = selectedEmpId ? parseInt(selectedEmpId) : null;

  const {
    data: attendanceRecords,
    isError: attendanceFailed,
    refetch: reloadAttendance,
  } = useQuery<AttRecord[]>({
    queryKey: companyQueryKey(
      "/api/factory/employee-attendance/employee",
      selectedCompany?.id,
      empIdNum,
      startDate,
      endDate
    ),
    queryFn: async () => {
      if (!empIdNum) return [];
      return readEmployeeAttendance(empIdNum, startDate, endDate);
    },
    enabled: Boolean(selectedCompany?.id) && !!empIdNum && !!startDate && !!endDate,
  });

  useEffect(() => {
    const dates = generateDateRange(startDate, endDate);
    const next: Record<string, boolean> = {};
    for (const d of dates) next[d] = false;
    if (attendanceRecords) {
      for (const r of attendanceRecords) next[r.attendanceDate] = r.status !== "Absent";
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

  const saveMutation = useMutation({
    mutationFn: (payload: { records: EmployeeAttendanceBulkRecord[]; credentials?: AttendanceAdminCredentials }) => {
      if (!recordChanges.allowed) throw new Error(recordChanges.reason ?? "");
      return apiRequest("POST", "/api/factory/employee-attendance/bulk", {
        records: payload.records,
        ...payload.credentials,
      });
    },
    onSuccess: (_, { records }) => {
      setApprovalOpen(false);
      setPendingApprovalRecords(null);
      void queryClient.invalidateQueries({
        queryKey: companyQueryKey(
          "/api/factory/employee-attendance/employee",
          selectedCompany?.id,
          empIdNum,
          startDate,
          endDate
        ),
      });
      toast({ title: "Attendance saved", description: `${records.length} days saved.` });
    },
    onError: (err: ClientErrorLike) => {
      if (err?._handledGlobally) return;
      toast({ title: "Save failed", description: err.message, variant: "destructive" });
    },
  });

  const handleSave = () => {
    if (!selectedCompany?.id || !empIdNum) return;
    const existingStatusMap: Record<string, string> = {};
    if (attendanceRecords) for (const r of attendanceRecords) existingStatusMap[r.attendanceDate] = r.status;
    const records = saveDates.map((d) => {
      const existing = existingStatusMap[d];
      const presentStatus = existing && existing !== "Absent" ? existing : "Present";
      return { employeeId: empIdNum, attendanceDate: d, status: checkedDates[d] ? presentStatus : "Absent" };
    });
    if (approvalRequired) {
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

  const markAllDates = (present: boolean) => setCheckedDates(Object.fromEntries(dates.map((d) => [d, present])));
  const selectedEmp = (empList ?? []).find((e) => e.id === empIdNum);

  const weeks = groupIntoWeeks(dates);
  return {
    approvalRequired,
    attendanceFailed,
    // Saving before the marked days are known would overwrite them as absent.
    attendanceLoaded: Boolean(attendanceRecords),
    markAllDates,
    reloadAttendance,
    absentCount,
    approvalDates,
    approvalOpen,
    approveAttendanceSave,
    checkedDates,
    dates,
    empComboOpen,
    empIdNum,
    empList,
    endDate,
    handleSave,
    presentCount,
    recordChanges,
    saveMutation,
    selectedEmp,
    selectedEmpId,
    setApprovalOpen,
    setCheckedDates,
    setEmpComboOpen,
    setEndDate,
    setSelectedEmpId,
    setStartDate,
    startDate,
    weeks,
  };
}

async function readEmployeeAttendance(employeeId: number, startDate: string, endDate: string): Promise<AttRecord[]> {
  const res = await fetch(
    `/api/factory/employee-attendance/employee/${employeeId}?startDate=${startDate}&endDate=${endDate}`,
    { credentials: "include" }
  );
  if (!res.ok) throw new Error("Failed");
  return res.json();
}

function groupIntoWeeks(dates: string[]) {
  return dates.reduce<string[][]>((acc, d) => {
    if (acc.length === 0 || acc[acc.length - 1].length === 7) acc.push([]);
    acc[acc.length - 1].push(d);
    return acc;
  }, []);
}
