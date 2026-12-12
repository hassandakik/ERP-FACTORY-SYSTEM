import { createHash } from "node:crypto";
import { and, asc, eq, gte, lte, lt } from "drizzle-orm";
import {
  employeeAttendance,
  employees,
  factoryAttendance,
  factoryAttendanceDevicePeople,
  factoryAttendanceDevices,
  factoryAttendanceScanEvents,
  factoryAttendanceShiftDays,
  factoryWorkers,
  locations,
} from "@shared/schema";
import type { DatabaseOrTransaction } from "../../db";
import type {
  MachineAttendanceReport,
  MachineAttendanceRow,
  MachineDayCalculation,
  MachinePunch,
} from "@shared/factoryMachineAttendanceContract";
import { toMoney } from "../../lib/money";
import { AttendanceDeviceError } from "./deviceManagement";
import { addCalendarDays, calculateMachineDay, enumerateDates, shiftWindow } from "./machineDayCalculation";
import { personKey } from "./machineScheduleService";

const days = factoryAttendanceShiftDays;
const mappings = factoryAttendanceDevicePeople;
const devices = factoryAttendanceDevices;
const scans = factoryAttendanceScanEvents;
type ReportOptions = { includePickers?: boolean; workerIds?: readonly number[] };

export function fingerprintDay(
  day: typeof days.$inferSelect,
  calculation: MachineDayCalculation,
  outsideIds: string[]
): string {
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

export async function loadMachineAttendanceReport(
  db: DatabaseOrTransaction,
  companyId: number,
  from: string,
  to: string,
  options: ReportOptions = {}
): Promise<MachineAttendanceReport> {
  try {
    enumerateDates(from, to);
  } catch (error) {
    throw new AttendanceDeviceError(error instanceof Error ? error.message : "Invalid date range");
  }
  const start = addCalendarDays(from, -2);
  const end = addCalendarDays(to, 2);
  const [
    scheduleRows,
    workerRows,
    employeeRows,
    locationRows,
    deviceRows,
    mappingRows,
    eventRows,
    workerOfficial,
    employeeOfficial,
  ] = await Promise.all([
    db
      .select()
      .from(days)
      .where(and(eq(days.companyId, companyId), gte(days.workDate, start), lte(days.workDate, end)))
      .orderBy(asc(days.workDate), asc(days.id))
      .limit(6501),
    db
      .select({
        id: factoryWorkers.id,
        name: factoryWorkers.fullName,
        code: factoryWorkers.employeeCode,
        active: factoryWorkers.active,
        contractStartDate: factoryWorkers.contractStartDate,
        contractEndDate: factoryWorkers.contractEndDate,
        baseSalary: factoryWorkers.baseSalary,
        hourlyRate: factoryWorkers.hourlyRate,
        overtimeRate: factoryWorkers.overtimeRate,
        salaryType: factoryWorkers.salaryType,
        payFrequency: factoryWorkers.payFrequency,
      })
      .from(factoryWorkers)
      .where(eq(factoryWorkers.companyId, companyId))
      .orderBy(asc(factoryWorkers.fullName))
      .limit(5001),
    db
      .select({
        id: employees.id,
        firstName: employees.firstName,
        lastName: employees.lastName,
        code: employees.code,
        active: employees.active,
        deletedAt: employees.deletedAt,
        joinDate: employees.joinDate,
      })
      .from(employees)
      .where(and(eq(employees.companyId, companyId), eq(employees.employeeType, "Employee")))
      .orderBy(asc(employees.firstName))
      .limit(5001),
    db
      .select({ id: locations.id, name: locations.name, active: locations.active })
      .from(locations)
      .where(eq(locations.companyId, companyId))
      .orderBy(asc(locations.name))
      .limit(1001),
    db
      .select({
        id: devices.id,
        locationId: devices.locationId,
        timezone: devices.timezone,
        enabled: devices.enabled,
        lastSeenAt: devices.lastSeenAt,
        lastSyncAt: devices.lastSyncAt,
      })
      .from(devices)
      .where(eq(devices.companyId, companyId))
      .limit(501),
    db
      .select({
        workerId: mappings.workerId,
        employeeId: mappings.employeeId,
        deviceId: mappings.deviceId,
        active: mappings.active,
      })
      .from(mappings)
      .where(eq(mappings.companyId, companyId))
      .limit(20001),
    db
      .select({
        id: scans.id,
        workerId: mappings.workerId,
        employeeId: mappings.employeeId,
        deviceId: scans.deviceId,
        mappingActive: mappings.active,
        mappingUpdatedAt: mappings.updatedAt,
        locationId: scans.locationId,
        timezone: scans.deviceTimezone,
        deviceUserId: scans.deviceUserId,
        localAt: scans.deviceLocalAt,
        occurredAt: scans.occurredAt,
        punchState: scans.punchState,
        verifyMode: scans.verifyMode,
      })
      .from(scans)
      .leftJoin(
        mappings,
        and(
          eq(mappings.companyId, scans.companyId),
          eq(mappings.deviceId, scans.deviceId),
          eq(mappings.deviceUserId, scans.deviceUserId)
        )
      )
      .where(
        and(
          eq(scans.companyId, companyId),
          gte(scans.deviceLocalAt, start + " 00:00:00"),
          lt(scans.deviceLocalAt, addCalendarDays(end, 1) + " 00:00:00")
        )
      )
      .orderBy(asc(scans.id))
      .limit(50001),
    db
      .select({
        id: factoryAttendance.id,
        workerId: factoryAttendance.workerId,
        date: factoryAttendance.attendanceDate,
        status: factoryAttendance.status,
      })
      .from(factoryAttendance)
      .where(
        and(
          eq(factoryAttendance.companyId, companyId),
          gte(factoryAttendance.attendanceDate, from),
          lte(factoryAttendance.attendanceDate, to)
        )
      )
      .limit(30001),
    db
      .select({
        id: employeeAttendance.id,
        employeeId: employeeAttendance.employeeId,
        date: employeeAttendance.attendanceDate,
        status: employeeAttendance.status,
      })
      .from(employeeAttendance)
      .where(
        and(
          eq(employeeAttendance.companyId, companyId),
          gte(employeeAttendance.attendanceDate, from),
          lte(employeeAttendance.attendanceDate, to)
        )
      )
      .limit(30001),
  ]);
  if (
    scheduleRows.length > 6500 ||
    workerRows.length > 5000 ||
    employeeRows.length > 5000 ||
    locationRows.length > 1000 ||
    deviceRows.length > 500 ||
    mappingRows.length > 20000 ||
    eventRows.length > 50000 ||
    workerOfficial.length > 30000 ||
    employeeOfficial.length > 30000
  ) {
    throw new AttendanceDeviceError(
      "Attendance report is too large; use a shorter date range. No partial approval is allowed."
    );
  }
  const workersById = new Map(workerRows.map((worker) => [worker.id, worker]));
  const employeesById = new Map(employeeRows.map((employee) => [employee.id, employee]));
  const locationsById = new Map(locationRows.map((location) => [location.id, location]));
  const deviceById = new Map(deviceRows.map((device) => [device.id, device]));
  const officialByKey = new Map<string, { id: number; status: string }>([
    ...workerOfficial.map((row) => ["worker:" + row.workerId + ":" + row.date, row] as const),
    ...employeeOfficial.map((row) => ["employee:" + row.employeeId + ":" + row.date, row] as const),
  ]);
  const schedulesByPerson = new Map<string, typeof scheduleRows>();
  const eventsByPerson = new Map<string, typeof eventRows>();
  const mappedDevices = new Map<string, Set<number>>();
  for (const day of scheduleRows) {
    const key = personKey(day);
    const list = schedulesByPerson.get(key) ?? [];
    list.push(day);
    schedulesByPerson.set(key, list);
  }
  for (const mapping of mappingRows) {
    if (!mapping.active) continue;
    const key = personKey(mapping);
    const set = mappedDevices.get(key) ?? new Set<number>();
    set.add(mapping.deviceId);
    mappedDevices.set(key, set);
  }
  const unlinked = (event: (typeof eventRows)[number]) =>
    (event.workerId === null && event.employeeId === null) ||
    (event.mappingActive === false &&
      (!event.occurredAt || !event.mappingUpdatedAt || event.occurredAt >= event.mappingUpdatedAt));
  for (const event of eventRows) {
    if (unlinked(event)) continue;
    const key = personKey(event);
    const list = eventsByPerson.get(key) ?? [];
    list.push(event);
    eventsByPerson.set(key, list);
  }
  const now = Date.now();
  const rows: MachineAttendanceRow[] = [];
  const assigned = new Set<string>();
  const personFilter = options.workerIds ? new Set(options.workerIds) : null;
  for (const [key, personDays] of schedulesByPerson) {
    const windows = new Map(personDays.map((day) => [day.id, shiftWindow(day)]));
    const events = eventsByPerson.get(key) ?? [];
    const belonging = (day: typeof days.$inferSelect, event: (typeof eventRows)[number]) => {
      if (event.locationId !== day.locationId || event.timezone !== day.timezone) return false;
      const window = windows.get(day.id);
      if (!window) return false;
      if (event.occurredAt) {
        const at = event.occurredAt.getTime();
        return at >= window.captureStart && at <= window.captureEnd;
      }
      return (
        event.localAt.slice(0, 10) >= day.workDate &&
        event.localAt.slice(0, 10) <= addCalendarDays(day.workDate, day.endMinute < day.startMinute ? 1 : 0)
      );
    };
    for (const day of personDays) {
      const window = windows.get(day.id);
      const conflicts =
        !!window &&
        day.dayKind === "work" &&
        personDays.some((other) => {
          const otherWindow = windows.get(other.id);
          return (
            other.id !== day.id &&
            other.dayKind === "work" &&
            otherWindow &&
            otherWindow.captureStart <= window.captureEnd &&
            otherWindow.captureEnd >= window.captureStart
          );
        });
      const selectedEvents = events.filter(
        (event) =>
          belonging(day, event) &&
          (day.dayKind === "work" || !personDays.some((other) => other.dayKind === "work" && belonging(other, event)))
      );
      for (const event of selectedEvents) assigned.add(String(event.id));
      if (
        day.workDate < from ||
        day.workDate > to ||
        (personFilter && (day.workerId === null || !personFilter.has(day.workerId)))
      )
        continue;
      const worker = day.workerId === null ? undefined : workersById.get(day.workerId);
      const employee = day.employeeId === null ? undefined : employeesById.get(day.employeeId);
      const kind = day.workerId === null ? "employee" : "worker";
      const personId = day.workerId ?? day.employeeId!;
      const official = officialByKey.get(key + ":" + day.workDate);
      const relevantDevices = [...(mappedDevices.get(key) ?? [])].flatMap((id) => {
        const device = deviceById.get(id);
        return device && device.locationId === day.locationId && device.timezone === day.timezone ? [device] : [];
      });
      const reconciled =
        relevantDevices.length > 0 &&
        relevantDevices.every(
          (device) =>
            device.enabled &&
            device.lastSyncAt !== null &&
            device.lastSyncAt.getTime() >= (window?.end ?? Infinity) &&
            device.lastSeenAt !== null &&
            device.lastSeenAt.getTime() >= (window?.captureEnd ?? Infinity) &&
            now - device.lastSeenAt.getTime() <= 300_000
        );
      const punches: MachinePunch[] = selectedEvents.map((event) => ({
        id: String(event.id),
        deviceId: event.deviceId,
        localAt: event.localAt,
        occurredAt: event.occurredAt?.toISOString() ?? null,
        punchState: event.punchState,
        verifyMode: event.verifyMode,
      }));
      let calculation = calculateMachineDay(day, punches, now, reconciled, conflicts);
      const outside = events
        .filter(
          (event) => event.localAt.slice(0, 10) === day.workDate && !personDays.some((other) => belonging(other, event))
        )
        .map((event) => String(event.id));
      if (outside.length)
        calculation = {
          ...calculation,
          status: "Needs review",
          complete: false,
          issues: [...calculation.issues, "Punch outside scheduled location/time window"],
        };
      const unresolved = eventRows
        .filter(
          (event) =>
            unlinked(event) &&
            event.locationId === day.locationId &&
            (event.occurredAt && window
              ? event.occurredAt.getTime() >= window.captureStart && event.occurredAt.getTime() <= window.captureEnd
              : event.localAt.slice(0, 10) === day.workDate)
        )
        .map((event) => String(event.id));
      if (unresolved.length && calculation.status === "Absent") {
        calculation = {
          ...calculation,
          status: "Needs review",
          complete: false,
          issues: [...calculation.issues, "Unmapped or retired PIN scans require reconciliation before absence"],
        };
      }
      const fingerprint = fingerprintDay(
        day,
        calculation,
        [...outside, ...(calculation.status === "Needs review" && !selectedEvents.length ? unresolved : [])].sort()
      );
      const actualStatus = official?.status ?? null;
      const offDay = calculation.status === "Rest" || calculation.status === "Holiday";
      const statusConflict = actualStatus !== null && (offDay || actualStatus !== calculation.status);
      const validPerson = worker
        ? worker.active &&
          (!worker.contractStartDate || worker.contractStartDate <= day.workDate) &&
          (!worker.contractEndDate || worker.contractEndDate >= day.workDate)
        : !!employee?.active && !employee.deletedAt && (!employee.joinDate || employee.joinDate <= day.workDate);
      const approvalBlock = day.approval
        ? "Already approved; use the existing manual correction workflow if needed"
        : !validPerson
          ? "Person is inactive or outside their contract"
          : !calculation.complete
            ? "Shift or device evidence not complete"
            : statusConflict
              ? "Existing manual attendance differs; resolve in the official register"
              : null;
      const changedAfterApproval =
        !!day.approval &&
        (day.approval.fingerprint !== fingerprint ||
          (day.approval.officialAttendanceId === null && actualStatus !== null) ||
          (day.approval.officialAttendanceId !== null &&
            (day.approval.officialAttendanceId !== official?.id || day.approval.status !== actualStatus)));
      const regularMinutes = day.approval?.calculation.regularMinutes ?? calculation.regularMinutes;
      const overtimeMinutes = day.approval?.calculation.overtimeMinutes ?? calculation.overtimeMinutes;
      const selectedStatus = day.approval?.status ?? calculation.status;
      const paidUnits =
        selectedStatus === "Half Day" ? 0.5 : ["Present", "Late", "Leave"].includes(selectedStatus) ? 1 : 0;
      const daily = worker?.salaryType === "Daily" || worker?.payFrequency === "Daily";
      const hourly = worker?.payFrequency === "Hourly" || worker?.salaryType === "Hourly";
      rows.push({
        id: day.id,
        date: day.workDate,
        kind,
        personId,
        name: worker?.name ?? (employee ? employee.firstName + " " + employee.lastName : "Unknown"),
        code: worker?.code ?? employee?.code ?? null,
        locationId: day.locationId,
        location: locationsById.get(day.locationId)?.name ?? String(day.locationId),
        shiftName: day.shiftName,
        dayKind: day.dayKind,
        timezone: day.timezone,
        calculation,
        officialStatus: actualStatus,
        approval: day.approval,
        changedAfterApproval,
        fingerprint,
        canApprove: approvalBlock === null,
        approvalBlock,
        hourlyEstimate:
          hourly && regularMinutes !== null
            ? toMoney(worker?.hourlyRate).times(regularMinutes).div(60).toFixed(2)
            : null,
        dailyEstimate: daily && calculation.complete ? toMoney(worker?.baseSalary).times(paidUnits).toFixed(2) : null,
        overtimeEstimate:
          worker && overtimeMinutes !== null
            ? toMoney(worker.overtimeRate).times(overtimeMinutes).div(60).toFixed(2)
            : null,
      });
    }
  }
  const unassigned = eventRows.filter(
    (event) => event.localAt.slice(0, 10) >= from && event.localAt.slice(0, 10) <= to && !assigned.has(String(event.id))
  );
  const picker = options.includePickers !== false;
  const roster = [
    ...workerRows
      .filter((row) => row.active)
      .map((row) => ({ kind: "worker" as const, personId: row.id, name: row.name, code: row.code })),
    ...employeeRows
      .filter((row) => row.active && !row.deletedAt)
      .map((row) => ({
        kind: "employee" as const,
        personId: row.id,
        name: row.firstName + " " + row.lastName,
        code: row.code,
      })),
  ];
  return {
    companyId,
    from,
    to,
    rows: rows.sort((a, b) => a.date.localeCompare(b.date) || a.name.localeCompare(b.name)),
    locations: picker ? locationRows.filter((row) => row.active).map(({ id, name }) => ({ id, name })) : [],
    people: picker ? roster : [],
    peopleTruncated: false,
    unassignedCount: unassigned.length,
    unassignedScans: unassigned.slice(0, 100).map((event) => ({
      id: String(event.id),
      deviceId: event.deviceId,
      deviceUserId: event.deviceUserId,
      localAt: event.localAt,
      person: unlinked(event)
        ? null
        : event.workerId !== null
          ? (workersById.get(event.workerId)?.name ?? null)
          : event.employeeId !== null
            ? (employeesById.get(event.employeeId)?.code ?? null)
            : null,
    })),
  };
}
