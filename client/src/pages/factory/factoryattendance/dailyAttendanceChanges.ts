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
