import type { MachineAttendanceRow } from "@shared/factoryMachineAttendanceContract";
import type { MachineReportIndex } from "./machineAttendanceRow";
import type { ScanEvent } from "./machineAttendanceReportData";
import { toPunch } from "./machinePunch";
import { FACE_VERIFY_MODE } from "./facePresence";

/** The parts of the report index a face-only day needs. */
type FaceIndex = Pick<
  MachineReportIndex,
  "workersById" | "employeesById" | "locationsById" | "eventsByPerson" | "officialByKey"
>;

function faceDays(events: ScanEvent[], from: string, to: string) {
  const days = new Map<string, ScanEvent[]>();
  for (const event of events) {
    const date = event.localAt.slice(0, 10);
    if (!event.processedAt || event.verifyMode !== FACE_VERIFY_MODE || date < from || date > to) continue;
    const list = days.get(date) ?? [];
    list.push(event);
    days.set(date, list);
  }
  return days;
}

function identity(index: FaceIndex, event: ScanEvent) {
  if (event.workerId !== null) {
    const worker = index.workersById.get(event.workerId);
    return worker && { kind: "worker" as const, personId: worker.id, name: worker.name, code: worker.code };
  }
  const employee = index.employeesById.get(event.employeeId ?? -1);
  return (
    employee && {
      kind: "employee" as const,
      personId: employee.id,
      name: employee.firstName + " " + employee.lastName,
      code: employee.code,
    }
  );
}

// Read-only attendance evidence. Negative IDs cannot be submitted as schedule IDs.
// Keep scheduled calculations and payroll approval inputs separate.
export function addFacePresenceRows(
  index: FaceIndex,
  from: string,
  to: string,
  rows: MachineAttendanceRow[],
  assigned: Set<string>
) {
  const scheduled = new Set(rows.map((row) => row.kind + ":" + row.personId + ":" + row.date));
  for (const [key, events] of index.eventsByPerson) {
    for (const [date, group] of faceDays(events, from, to)) {
      const dayKey = key + ":" + date;
      if (scheduled.has(dayKey) || index.officialByKey.get(dayKey)?.status !== "Present") continue;
      const row = faceRow(index, date, group);
      if (row) {
        rows.push(row);
        row.calculation.scans.forEach((scan) => assigned.add(scan.id));
      }
    }
  }
}
function faceRow(index: FaceIndex, date: string, group: ScanEvent[]): MachineAttendanceRow | undefined {
  const first = group.sort((a, b) => a.localAt.localeCompare(b.localAt))[0];
  if (!first) return;
  const person = identity(index, first);
  if (!person) return;
  const scans = group.map(toPunch);
  return {
    ...person,
    id: -Number(first.id),
    date,
    locationId: first.locationId,
    location: index.locationsById.get(first.locationId)?.name ?? "—",
    timezone: first.timezone,
    shiftName: "—",
    dayKind: "face",
    officialStatus: "Present",
    approval: null,
    changedAfterApproval: false,
    canApprove: false,
    approvalBlock: null,
    fingerprint: "",
    hourlyEstimate: null,
    dailyEstimate: null,
    overtimeEstimate: null,
    calculation: {
      status: "Present",
      clockIn: first.occurredAt?.toISOString() ?? null,
      clockOut: null,
      workedMinutes: null,
      regularMinutes: null,
      overtimeMinutes: null,
      lateMinutes: null,
      earlyMinutes: null,
      breakMinutes: null,
      shiftStartAt: null,
      shiftEndAt: null,
      complete: false,
      issues: [],
      scans,
    },
  };
}
