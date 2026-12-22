/** Turns one scheduled day and its scans into a reviewable attendance row. */
import { createHash } from "node:crypto";
import type {
  MachineAttendanceRow,
  MachineDayCalculation,
  MachinePunch,
} from "@shared/factoryMachineAttendanceContract";
import { defined } from "@shared/defined";
import { toMoney } from "../../lib/money";
import type { MachineReportData, ScanEvent, ScheduleDay } from "./machineAttendanceReportData";
import { addCalendarDays, calculateMachineDay, shiftWindow } from "./machineDayCalculation";
import { personKey } from "./machineScheduleService";

type ShiftWindow = ReturnType<typeof shiftWindow>;
type Worker = MachineReportData["workerRows"][number];
type Employee = MachineReportData["employeeRows"][number];
type Device = MachineReportData["deviceRows"][number];
type Official = { id: number; status: string };

export function fingerprintDay(day: ScheduleDay, calculation: MachineDayCalculation, outsideIds: string[]): string {
  const data = [
    day.id,
    day.companyId,
    day.workerId,
    day.employeeId,
    day.workDate,
    day.locationId,
    day.timezone,
    day.shiftName,
    day.dayKind,
    day.startMinute,
    day.endMinute,
    day.graceMinutes,
    day.breakMinutes,
    day.halfDayMinutes,
    calculation.scans,
    outsideIds,
  ];
  return createHash("sha256").update(JSON.stringify(data)).digest("hex");
}

/** A scan nobody owns: its PIN was never mapped, or was retired before the scan. */
export function isUnlinkedScan(event: ScanEvent): boolean {
  return (
    (event.workerId === null && event.employeeId === null) ||
    (event.mappingActive === false &&
      (!event.occurredAt || !event.mappingUpdatedAt || event.occurredAt >= event.mappingUpdatedAt))
  );
}

function groupByPerson<T extends { workerId: number | null; employeeId: number | null }>(rows: readonly T[]) {
  const groups = new Map<string, T[]>();
  for (const row of rows) {
    const key = personKey(row);
    const list = groups.get(key) ?? [];
    list.push(row);
    groups.set(key, list);
  }
  return groups;
}

export function indexReportData(data: MachineReportData) {
  const mappedDevices = new Map<string, Set<number>>();
  for (const mapping of data.mappingRows) {
    if (!mapping.active) continue;
    const key = personKey(mapping);
    const set = mappedDevices.get(key) ?? new Set<number>();
    set.add(mapping.deviceId);
    mappedDevices.set(key, set);
  }
  return {
    workersById: new Map(data.workerRows.map((worker) => [worker.id, worker])),
    employeesById: new Map(data.employeeRows.map((employee) => [employee.id, employee])),
    locationsById: new Map(data.locationRows.map((location) => [location.id, location])),
    deviceById: new Map(data.deviceRows.map((device) => [device.id, device])),
    officialByKey: new Map<string, Official>([
      ...data.workerOfficial.map((row) => ["worker:" + row.workerId + ":" + row.date, row] as const),
      ...data.employeeOfficial.map((row) => ["employee:" + row.employeeId + ":" + row.date, row] as const),
    ]),
    schedulesByPerson: groupByPerson(data.scheduleRows),
    eventsByPerson: groupByPerson(data.eventRows.filter((event) => !isUnlinkedScan(event))),
    unlinkedEvents: data.eventRows.filter(isUnlinkedScan),
    mappedDevices,
  };
}
export type MachineReportIndex = ReturnType<typeof indexReportData>;

function belongsToShift(day: ScheduleDay, window: ShiftWindow | undefined, event: ScanEvent): boolean {
  if (event.locationId !== day.locationId || event.timezone !== day.timezone) return false;
  if (!window) return false;
  if (event.occurredAt) {
    const at = event.occurredAt.getTime();
    return at >= window.captureStart && at <= window.captureEnd;
  }
  return (
    event.localAt.slice(0, 10) >= day.workDate &&
    event.localAt.slice(0, 10) <= addCalendarDays(day.workDate, day.endMinute < day.startMinute ? 1 : 0)
  );
}

/** One person's schedule and scans around the period, with the shift-matching rules bound to them. */
export function personEvidence(key: string, personDays: readonly ScheduleDay[], events: readonly ScanEvent[]) {
  const windows = new Map(personDays.map((day) => [day.id, shiftWindow(day)]));
  const belongs = (day: ScheduleDay, event: ScanEvent) => belongsToShift(day, windows.get(day.id), event);
  return {
    key,
    window: (day: ScheduleDay) => windows.get(day.id) ?? null,
    /** Two work shifts whose capture windows overlap cannot share scans safely. */
    conflicts(day: ScheduleDay): boolean {
      const window = windows.get(day.id);
      if (!window || day.dayKind !== "work") return false;
      return personDays.some((other) => {
        const otherWindow = windows.get(other.id);
        return (
          other.id !== day.id &&
          other.dayKind === "work" &&
          !!otherWindow &&
          otherWindow.captureStart <= window.captureEnd &&
          otherWindow.captureEnd >= window.captureStart
        );
      });
    },
    /** Scans of the day; an off day never takes a scan that a work shift claims. */
    scansOf: (day: ScheduleDay) =>
      events.filter(
        (event) =>
          belongs(day, event) &&
          (day.dayKind === "work" || !personDays.some((other) => other.dayKind === "work" && belongs(other, event)))
      ),
    /** Scans on the work date that no scheduled shift covers. */
    outsideOf: (day: ScheduleDay) =>
      events
        .filter(
          (event) => event.localAt.slice(0, 10) === day.workDate && !personDays.some((other) => belongs(other, event))
        )
        .map((event) => String(event.id)),
  };
}
export type PersonEvidence = ReturnType<typeof personEvidence>;

/** Every terminal the person can use at this location has uploaded past the shift and is online now. */
function devicesReconciled(devices: readonly Device[], window: ShiftWindow, now: number): boolean {
  return (
    devices.length > 0 &&
    devices.every(
      (device) =>
        device.enabled &&
        device.lastSyncAt !== null &&
        device.lastSyncAt.getTime() >= (window?.end ?? Infinity) &&
        device.lastSeenAt !== null &&
        device.lastSeenAt.getTime() >= (window?.captureEnd ?? Infinity) &&
        now - device.lastSeenAt.getTime() <= 300_000
    )
  );
}

function devicesFor(day: ScheduleDay, key: string, index: MachineReportIndex): Device[] {
  return [...(index.mappedDevices.get(key) ?? [])].flatMap((id) => {
    const device = index.deviceById.get(id);
    return device && device.locationId === day.locationId && device.timezone === day.timezone ? [device] : [];
  });
}

function unresolvedScans(day: ScheduleDay, window: ShiftWindow, unlinked: readonly ScanEvent[]): string[] {
  return unlinked
    .filter(
      (event) =>
        event.locationId === day.locationId &&
        (event.occurredAt && window
          ? event.occurredAt.getTime() >= window.captureStart && event.occurredAt.getTime() <= window.captureEnd
          : event.localAt.slice(0, 10) === day.workDate)
    )
    .map((event) => String(event.id));
}

const toPunch = (event: ScanEvent): MachinePunch => ({
  id: String(event.id),
  deviceId: event.deviceId,
  localAt: event.localAt,
  occurredAt: event.occurredAt?.toISOString() ?? null,
  punchState: event.punchState,
  verifyMode: event.verifyMode,
});

const needsReview = (calculation: MachineDayCalculation, issue: string): MachineDayCalculation => ({
  ...calculation,
  status: "Needs review",
  complete: false,
  issues: [...calculation.issues, issue],
});

function reviewDay(
  day: ScheduleDay,
  person: PersonEvidence,
  selected: readonly ScanEvent[],
  index: MachineReportIndex,
  now: number
) {
  const window = person.window(day);
  const reconciled = devicesReconciled(devicesFor(day, person.key, index), window, now);
  let calculation = calculateMachineDay(day, selected.map(toPunch), now, reconciled, person.conflicts(day));
  const outside = person.outsideOf(day);
  if (outside.length) calculation = needsReview(calculation, "Punch outside scheduled location/time window");
  const unresolved = unresolvedScans(day, window, index.unlinkedEvents);
  if (unresolved.length && calculation.status === "Absent") {
    calculation = needsReview(calculation, "Unmapped or retired PIN scans require reconciliation before absence");
  }
  const blocking = calculation.status === "Needs review" && !selected.length ? unresolved : [];
  return { calculation, fingerprint: fingerprintDay(day, calculation, [...outside, ...blocking].sort()) };
}

function isEligible(workDate: string, worker: Worker | undefined, employee: Employee | undefined): boolean {
  if (worker) {
    return (
      worker.active &&
      (!worker.contractStartDate || worker.contractStartDate <= workDate) &&
      (!worker.contractEndDate || worker.contractEndDate >= workDate)
    );
  }
  return !!employee?.active && !employee.deletedAt && (!employee.joinDate || employee.joinDate <= workDate);
}

function approvalBlockFor(
  day: ScheduleDay,
  calculation: MachineDayCalculation,
  eligible: boolean,
  officialStatus: string | null
): string | null {
  if (day.approval) return "Already approved; use the existing manual correction workflow if needed";
  if (!eligible) return "Person is inactive or outside their contract";
  if (!calculation.complete) return "Shift or device evidence not complete";
  const offDay = calculation.status === "Rest" || calculation.status === "Holiday";
  if (officialStatus !== null && (offDay || officialStatus !== calculation.status)) {
    return "Existing manual attendance differs; resolve in the official register";
  }
  return null;
}

function hasChangedAfterApproval(day: ScheduleDay, fingerprint: string, official: Official | undefined): boolean {
  const { approval } = day;
  if (!approval) return false;
  if (approval.fingerprint !== fingerprint) return true;
  if (approval.officialAttendanceId === null) return official !== undefined;
  return approval.officialAttendanceId !== official?.id || approval.status !== official?.status;
}

/** Display-only pay estimates; payroll recalculates from the approved evidence. */
function payEstimates(day: ScheduleDay, calculation: MachineDayCalculation, worker: Worker | undefined) {
  if (!worker) return { hourlyEstimate: null, dailyEstimate: null, overtimeEstimate: null };
  const regularMinutes = day.approval?.calculation.regularMinutes ?? calculation.regularMinutes;
  const overtimeMinutes = day.approval?.calculation.overtimeMinutes ?? calculation.overtimeMinutes;
  const status = day.approval?.status ?? calculation.status;
  const paidUnits = status === "Half Day" ? 0.5 : ["Present", "Late", "Leave"].includes(status) ? 1 : 0;
  const daily = worker.salaryType === "Daily" || worker.payFrequency === "Daily";
  const hourly = worker.payFrequency === "Hourly" || worker.salaryType === "Hourly";
  const forMinutes = (rate: string | null, minutes: number | null) =>
    minutes === null ? null : toMoney(rate).times(minutes).div(60).toFixed(2);
  return {
    hourlyEstimate: hourly ? forMinutes(worker.hourlyRate, regularMinutes) : null,
    dailyEstimate: daily && calculation.complete ? toMoney(worker.baseSalary).times(paidUnits).toFixed(2) : null,
    overtimeEstimate: forMinutes(worker.overtimeRate, overtimeMinutes),
  };
}

function identify(day: ScheduleDay, index: MachineReportIndex) {
  if (day.workerId !== null) {
    const worker = index.workersById.get(day.workerId);
    const identity = {
      kind: "worker" as const,
      personId: day.workerId,
      name: worker?.name ?? "Unknown",
      code: worker?.code ?? null,
    };
    return { identity, worker, employee: undefined };
  }
  const personId = defined(day.employeeId, "scheduled person");
  const employee = index.employeesById.get(personId);
  const identity = {
    kind: "employee" as const,
    personId,
    name: employee ? employee.firstName + " " + employee.lastName : "Unknown",
    code: employee?.code ?? null,
  };
  return { identity, worker: undefined, employee };
}

export function buildAttendanceRow(
  day: ScheduleDay,
  person: PersonEvidence,
  selected: readonly ScanEvent[],
  index: MachineReportIndex,
  now: number
): MachineAttendanceRow {
  const { identity, worker, employee } = identify(day, index);
  const official = index.officialByKey.get(person.key + ":" + day.workDate);
  const officialStatus = official?.status ?? null;
  const { calculation, fingerprint } = reviewDay(day, person, selected, index, now);
  const eligible = isEligible(day.workDate, worker, employee);
  const approvalBlock = approvalBlockFor(day, calculation, eligible, officialStatus);
  return {
    id: day.id,
    date: day.workDate,
    ...identity,
    locationId: day.locationId,
    location: index.locationsById.get(day.locationId)?.name ?? String(day.locationId),
    shiftName: day.shiftName,
    dayKind: day.dayKind,
    timezone: day.timezone,
    calculation,
    officialStatus,
    approval: day.approval,
    changedAfterApproval: hasChangedAfterApproval(day, fingerprint, official),
    fingerprint,
    canApprove: approvalBlock === null,
    approvalBlock,
    ...payEstimates(day, calculation, worker),
  };
}
