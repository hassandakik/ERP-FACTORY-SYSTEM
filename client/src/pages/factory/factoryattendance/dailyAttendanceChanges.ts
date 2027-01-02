import type { AttendanceBulkRecord, AttendanceRecord, AttendanceStatus, WorkerRow } from "./types";

// An unchanged row on an older sheet must not undo another editor's correction.
export function dailyAttendanceChanges(
  sheet: { workers: Pick<WorkerRow, "id" | "active">[]; attendance: AttendanceRecord[] },
  date: string,
  statuses: Record<number, AttendanceStatus>,
  notes: Record<number, string>
): AttendanceBulkRecord[] {
  const previous = new Map(sheet.attendance.map((row) => [row.workerId, row]));
  const changes: AttendanceBulkRecord[] = [];
  for (const worker of sheet.workers) {
    if (worker.active === false) continue;
    const workerId = worker.id;
    const before = previous.get(workerId);
    const status = statuses[workerId];
    if (!status) continue;
    const note = notes[workerId] || undefined;
    if (before && before.status === status && (before.notes || undefined) === note) continue;
    changes.push({ workerId, attendanceDate: date, status, notes: note, shift: before?.shift || undefined });
  }
  return changes;
}

export function changedEmployeeRows<T extends { employeeId: number; status: string; notes?: string }>(
  records: T[],
  saved: readonly { employeeId: number; status: string; notes: string | null }[]
) {
  const previous = new Map(saved.map((row) => [row.employeeId, row]));
  return records.filter((row) => {
    const before = previous.get(row.employeeId);
    return !before || before.status !== row.status || (before.notes || "") !== (row.notes || "");
  });
}

// An unscanned person must not be submitted as Present when someone else is edited.
export function attendanceDefaults(
  people: readonly { id: number; active?: boolean | null }[],
  scanAttendance: boolean
) {
  const statuses: Record<number, AttendanceStatus> = {};
  for (const person of people) {
    if (person.active === false) statuses[person.id] = "Absent";
    else if (!scanAttendance) statuses[person.id] = "Present";
  }
  return statuses;
}
