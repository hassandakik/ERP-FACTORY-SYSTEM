/** Interface text for the fixed words the attendance API sends; the raw words stay the ones logic compares. */
import { factoryText, type FactoryMessageKey } from "@/i18n/catalog/factory";
import type { MachineAttendanceRow } from "@shared/factoryMachineAttendanceContract";

type Translate = (key: FactoryMessageKey) => string;

export const CHANGED_AFTER_APPROVAL = "Changed after approval";

const STATUS_KEYS: Readonly<Record<string, FactoryMessageKey>> = {
  Present: "factory.machineAttendance.statusPresent",
  Late: "factory.machineAttendance.statusLate",
  "Half Day": "factory.machineAttendance.statusHalfDay",
  Absent: "factory.machineAttendance.statusAbsent",
  Leave: "factory.machineAttendance.statusLeave",
  Rest: "factory.machineAttendance.statusRest",
  Holiday: "factory.machineAttendance.statusHoliday",
  Pending: "factory.machineAttendance.statusPending",
  "Missing punch": "factory.machineAttendance.statusMissingPunch",
  "Needs review": "factory.machineAttendance.statusNeedsReview",
  [CHANGED_AFTER_APPROVAL]: "factory.machineAttendance.statusChangedAfterApproval",
};
export const MACHINE_STATUSES = Object.keys(STATUS_KEYS);

const REASON_KEYS: Readonly<Record<string, FactoryMessageKey>> = {
  "Punch outside scheduled location/time window": "factory.machineAttendance.reasonOutsideWindow",
  "Unmapped or retired PIN scans require reconciliation before absence":
    "factory.machineAttendance.reasonUnmappedScans",
  "Overlapping shift capture windows": "factory.machineAttendance.reasonOverlappingShifts",
  "Shift time is ambiguous or nonexistent": "factory.machineAttendance.reasonAmbiguousShift",
  "Scans exist on an off day; review manually": "factory.machineAttendance.reasonOffDayScans",
  "Device not recently synchronized; absences and payroll require review":
    "factory.machineAttendance.reasonDeviceNotSynchronized",
  "Unpaired, ambiguous or unsupported scan sequence": "factory.machineAttendance.reasonUnpairedScans",
  "Check-out is incomplete": "factory.machineAttendance.reasonNoCheckOut",
  "No work inside the scheduled shift": "factory.machineAttendance.reasonNoWorkInShift",
  "Already approved; use the existing manual correction workflow if needed":
    "factory.machineAttendance.reasonAlreadyApproved",
  "Person is inactive or outside their contract": "factory.machineAttendance.reasonInactivePerson",
  "Shift or device evidence not complete": "factory.machineAttendance.reasonIncompleteEvidence",
  "Existing manual attendance differs; resolve in the official register":
    "factory.machineAttendance.reasonManualDiffers",
};

/** A word without a translation is shown as the server sent it, never hidden. */
export function statusLabel(status: string, t: Translate = factoryText): string {
  const key = STATUS_KEYS[status];
  return key ? t(key) : status;
}

export function reasonLabel(reason: string, t: Translate = factoryText): string {
  const key = REASON_KEYS[reason];
  return key ? t(key) : reason;
}

export function personKindLabel(kind: MachineAttendanceRow["kind"], t: Translate = factoryText): string {
  return t(kind === "worker" ? "factory.attendanceDeviceMappings.worker" : "factory.attendanceDeviceMappings.employee");
}
